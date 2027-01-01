import { migrateSceneDocument, type AudioCueSpec, type SceneDocument } from './schema';
import { hashSigned } from './math';

export const MAX_CUE_DURATION_SEC = 2.5;

const CUE_DURATIONS: Readonly<Record<AudioCueSpec['kind'], number>> = {
  kick: 0.55,
  pulse: 0.55,
  chime: 0.55,
  whoosh: 0.55,
  accent: 0.55,
  impact: 0.55,
  pop: 0.55,
  tick: 0.55,
  riser: 2.5,
  bass_drop: 1.8,
  glitch: 0.42,
  ding: 1.5,
};

export function getAudioCueDuration(kind: AudioCueSpec['kind']): number {
  return Math.min(MAX_CUE_DURATION_SEC, CUE_DURATIONS[kind]);
}

export function resolveAudioCues(rawDoc: SceneDocument): AudioCueSpec[] {
  const doc = migrateSceneDocument(rawDoc) as SceneDocument;
  const resolved: AudioCueSpec[] = [...(doc.audioCues ?? [])].map((cue) => ({ ...cue }));
  let sceneStart = 0;
  for (const scene of doc.scenes ?? []) {
    for (const cue of scene.audioCues ?? []) {
      resolved.push({ ...cue, t: sceneStart + cue.t });
    }
    sceneStart += scene.duration;
  }
  return resolved;
}

export function synthesizeCueSample(
  cue: AudioCueSpec,
  dt: number,
  seed: number,
  sampleIndex: number,
): [number, number] {
  if (dt < 0 || dt > getAudioCueDuration(cue.kind)) return [0, 0];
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
    case 'riser': {
      const progress = dt / getAudioCueDuration(cue.kind);
      const env = Math.sin(progress * Math.PI * 0.5) * 0.72;
      const frequency = (cue.pitchHz ?? 110) * (1 + progress * 5);
      const tone = Math.sin(2 * Math.PI * frequency * dt);
      const noise = hashSigned(seed ^ 0x4a31, sampleIndex) * progress * 0.16;
      return [(tone * 0.42 + noise) * env * gain, (tone * 0.4 + hashSigned(seed ^ 0x7b29, sampleIndex) * progress * 0.16) * env * gain];
    }
    case 'bass_drop': {
      const env = Math.exp(-dt * 2.7) * Math.min(1, dt / 0.004);
      const frequency = (cue.pitchHz ?? 52) * (0.72 + 0.28 * Math.exp(-dt * 5));
      const body = Math.sin(2 * Math.PI * frequency * dt) + 0.22 * Math.sin(2 * Math.PI * frequency * 0.5 * dt);
      const sub = body * env * gain * 0.78;
      return [sub, sub * 0.94];
    }
    case 'glitch': {
      const gate = Math.floor(dt * 32) % 4 === 3 ? 0.18 : 1;
      const env = Math.exp(-dt * 8) * gate;
      const frequency = (cue.pitchHz ?? 420) * (1 + ((Math.floor(dt * 19) % 3) - 1) * 0.17);
      const tone = Math.sin(2 * Math.PI * frequency * dt);
      return [(tone + hashSigned(seed ^ 0x1c3d, sampleIndex) * 0.24) * env * gain * 0.62, (tone + hashSigned(seed ^ 0x5e7f, sampleIndex) * 0.24) * env * gain * 0.62];
    }
    case 'ding': {
      const env = Math.exp(-dt * 3.8) * Math.min(1, dt / 0.003);
      const frequency = cue.pitchHz ?? 1046.5;
      const left = (Math.sin(2 * Math.PI * frequency * dt) + Math.sin(2 * Math.PI * frequency * 2.76 * dt) * 0.31) * env * gain * 0.44;
      const right = (Math.sin(2 * Math.PI * frequency * 1.004 * dt) + Math.sin(2 * Math.PI * frequency * 2.8 * dt) * 0.29) * env * gain * 0.44;
      return [left, right];
    }
  }
}

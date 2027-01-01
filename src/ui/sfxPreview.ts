import { getAudioCueDuration, resolveAudioCues, synthesizeCueSample } from '../core/audioCues';
import { DIAGNOSTIC_CODES, errorToDiagnostic, formatDiagnostic } from '../core/diagnostics';
import { ResourceLedger } from '../core/ledger';
import type { AudioCueSpec, AudioTrackSpec, SceneDocument } from '../core/schema';
import { getDocumentDuration } from '../core/evaluate';
import type { DecodedAudioPcm } from '../export/synthAudio';

const PREVIEW_CACHE_CAP_BYTES = 6 * 1024 * 1024;
const MAX_ACTIVE_VOICES = 12;

interface TemplateEntry {
  key: string;
  buffer: AudioBuffer;
  bytes: number;
  lastUsed: number;
  activeUses: number;
  duration: number;
}

interface ActiveVoice {
  source: AudioBufferSourceNode;
  gain: GainNode;
  cacheKey?: string;
}

interface ActiveTrackVoice {
  trackId: string;
  source: AudioBufferSourceNode;
  gain: GainNode;
}

export class SfxPreview {
  private context: AudioContext | null = null;
  private cues: AudioCueSpec[] = [];
  private tracks: AudioTrackSpec[] = [];
  private masterVolume = 1;
  private seed = 0;
  private readonly templates = new Map<string, TemplateEntry>();
  private readonly voices: ActiveVoice[] = [];
  private readonly trackVoices = new Map<string, ActiveTrackVoice>();
  private readonly trackBuffers = new Map<string, { pcm: DecodedAudioPcm; buffer: AudioBuffer }>();
  private audioAssets: ReadonlyMap<string, DecodedAudioPcm> | undefined;
  private cachedBytes = 0;
  private lastTime = 0;
  private playing = false;
  private muted = false;
  private sequence = 0;
  private duration = 0;

  constructor(private readonly ledger: ResourceLedger) {}

  async unlock(): Promise<void> {
    if (!this.context) {
      const Constructor = globalThis.AudioContext;
      if (!Constructor) throw new Error('Web Audio API is unavailable in this browser.');
      this.context = new Constructor({ sampleRate: 48_000 });
    }
    if (this.context.state === 'suspended') await this.context.resume();
  }

  setDocument(doc: SceneDocument): void {
    this.stopVoices();
    this.stopTrackVoices();
    this.lastTime = 0;
    this.playing = false;
    this.cues = resolveAudioCues(doc);
    this.tracks = doc.audioTracks ? [...doc.audioTracks] : [];
    this.masterVolume = Math.max(0, Math.min(1, doc.masterVolume ?? 1));
    this.seed = doc.seed | 0;
    this.duration = getDocumentDuration(doc);
  }

  setAudioAssets(assets: ReadonlyMap<string, DecodedAudioPcm> | undefined): void {
    this.audioAssets = assets;
    this.stopTrackVoices();
    // Drop cached AudioBuffers for removed or replaced assets
    for (const [assetId, cached] of Array.from(this.trackBuffers.entries())) {
      if (!assets || assets.get(assetId) !== cached.pcm) {
        this.trackBuffers.delete(assetId);
        this.ledger.release(`sfx-track-${assetId}`);
      }
    }
  }

  async setMuted(muted: boolean): Promise<void> {
    this.muted = muted;
    if (muted) {
      this.stopVoices();
      this.stopTrackVoices();
    } else {
      await this.unlock();
    }
  }

  seek(time: number): void {
    this.stopVoices();
    this.stopTrackVoices();
    this.lastTime = Math.max(0, time);
    this.playing = false;
  }

  sync(time: number, isPlaying: boolean): void {
    const nowTime = Math.max(0, time);
    if (this.muted || !this.context || this.context.state !== 'running') {
      if (!isPlaying) {
        this.stopVoices();
        this.stopTrackVoices();
      }
      this.lastTime = nowTime;
      this.playing = isPlaying;
      return;
    }
    if (!isPlaying) {
      this.stopVoices();
      this.stopTrackVoices();
      this.lastTime = nowTime;
      this.playing = false;
      return;
    }

    const wrappedLoop = nowTime < this.lastTime;
    if (wrappedLoop) {
      this.stopTrackVoices();
      this.fireBetween(this.lastTime, this.duration, this.duration + nowTime);
      this.fireBetween(-Number.EPSILON, nowTime, nowTime);
    } else if (this.playing) {
      this.fireBetween(this.lastTime, nowTime, nowTime);
    } else {
      this.fireBetween(this.lastTime - 0.02, nowTime, nowTime);
    }

    this.syncAudioTracks(nowTime);
    this.lastTime = nowTime;
    this.playing = true;
  }

  dispose(): void {
    this.stopVoices();
    this.stopTrackVoices();
    for (const assetId of Array.from(this.trackBuffers.keys())) {
      this.ledger.release(`sfx-track-${assetId}`);
    }
    this.trackBuffers.clear();
    for (const key of this.templates.keys()) this.evictTemplate(key);
    if (this.context && this.context.state !== 'closed') void this.context.close();
    this.context = null;
  }

  private getTrackBuffer(assetId: string): AudioBuffer | undefined {
    const context = this.context;
    const pcm = this.audioAssets?.get(assetId);
    if (!context || !pcm || pcm.left.length === 0 || pcm.sampleRate <= 0) return undefined;

    const existing = this.trackBuffers.get(assetId);
    if (existing && existing.pcm === pcm) return existing.buffer;

    const bytes = pcm.left.byteLength + pcm.right.byteLength;
    if (this.ledger.getSnapshot().overBudget) {
      return undefined;
    }

    const buffer = context.createBuffer(2, pcm.left.length, pcm.sampleRate);
    buffer.getChannelData(0).set(pcm.left);
    buffer.getChannelData(1).set(pcm.right.length === pcm.left.length ? pcm.right : pcm.left);
    this.trackBuffers.set(assetId, { pcm, buffer });
    this.ledger.register(`sfx-track-${assetId}`, 'audio', bytes, `Preview Track ${assetId}`);
    return buffer;
  }

  private syncAudioTracks(nowTime: number): void {
    const context = this.context;
    if (!context || this.muted || this.tracks.length === 0) {
      if (this.trackVoices.size > 0) this.stopTrackVoices();
      return;
    }

    for (const track of this.tracks) {
      const buffer = this.getTrackBuffer(track.assetId);
      if (!buffer) continue;

      const startSec = Math.max(0, track.startSec ?? 0);
      const offsetSec = Math.max(0, track.offsetSec ?? 0);
      const loop = Boolean(track.loop);
      const sourceDur = buffer.duration;
      const naturalDur = loop
        ? Math.max(0, this.duration - startSec)
        : Math.max(0, sourceDur - offsetSec);
      const trackDur =
        track.durationSec !== undefined ? Math.max(0, track.durationSec) : naturalDur;
      const endSec = startSec + trackDur;

      const active = this.trackVoices.get(track.id);
      const isInWindow = nowTime >= startSec && nowTime < endSec && trackDur > 0;

      if (!isInWindow) {
        if (active) this.stopTrackVoice(track.id);
        continue;
      }

      if (active) continue;

      const relT = nowTime - startSec;
      const remaining = Math.max(0.01, endSec - nowTime);
      let srcOffset = offsetSec + relT;
      if (loop && sourceDur > 0) {
        srcOffset = srcOffset % sourceDur;
      } else if (srcOffset >= sourceDur) {
        continue;
      }

      const source = context.createBufferSource();
      const gain = context.createGain();
      source.buffer = buffer;
      source.loop = loop;

      const targetVol = Math.max(0, Math.min(1, (track.volume ?? 1) * this.masterVolume));
      const fadeInSec = Math.max(0, track.fadeInSec ?? 0);
      const fadeOutSec = Math.max(0, track.fadeOutSec ?? 0);
      const nowCtx = context.currentTime;

      let initialGain = targetVol;
      if (fadeInSec > 0 && relT < fadeInSec) {
        initialGain = targetVol * (relT / fadeInSec);
      }
      if (fadeOutSec > 0 && remaining < fadeOutSec) {
        initialGain *= Math.max(0, remaining / fadeOutSec);
      }

      gain.gain.setValueAtTime(initialGain, nowCtx);
      if (fadeInSec > 0 && relT < fadeInSec) {
        gain.gain.linearRampToValueAtTime(targetVol, nowCtx + (fadeInSec - relT));
      }
      if (fadeOutSec > 0 && remaining > 0.01) {
        const fadeStartOffset = Math.max(0, remaining - fadeOutSec);
        if (fadeStartOffset > 0) {
          gain.gain.setValueAtTime(targetVol, nowCtx + fadeStartOffset);
        }
        gain.gain.linearRampToValueAtTime(0, nowCtx + remaining);
      }

      source.connect(gain);
      gain.connect(context.destination);

      const voice: ActiveTrackVoice = { trackId: track.id, source, gain };
      this.trackVoices.set(track.id, voice);
      source.onended = () => {
        if (this.trackVoices.get(track.id) === voice) {
          this.trackVoices.delete(track.id);
        }
        source.disconnect();
        gain.disconnect();
      };

      const playDur = loop ? remaining : Math.min(remaining, Math.max(0.01, sourceDur - srcOffset));
      source.start(nowCtx, srcOffset, playDur);
    }
  }

  private stopTrackVoice(trackId: string): void {
    const voice = this.trackVoices.get(trackId);
    if (!voice) return;
    this.trackVoices.delete(trackId);
    voice.source.onended = null;
    try {
      voice.source.stop();
    } catch (err) {
      const isAlreadyEnded = err instanceof Error && err.name === 'InvalidStateError';
      if (!isAlreadyEnded) {
        const diag = errorToDiagnostic('AUDIO', DIAGNOSTIC_CODES.AUDIO_VOICE_STOP_FAILED, err, {
          severity: 'warning',
          prefix: 'Failed to stop active audio track voice',
        });
        console.warn(formatDiagnostic(diag));
      }
    }
    voice.source.disconnect();
    voice.gain.disconnect();
  }

  private stopTrackVoices(): void {
    for (const trackId of Array.from(this.trackVoices.keys())) {
      this.stopTrackVoice(trackId);
    }
  }

  private fireBetween(after: number, through: number, nowTime: number): void {
    for (const cue of this.cues) {
      if (cue.t > after && cue.t <= through) {
        const lateBy = Math.max(0, nowTime - cue.t);
        if (lateBy < getAudioCueDuration(cue.kind)) this.playCue(cue, lateBy);
      }
    }
  }

  private pitchBucket(cue: AudioCueSpec): number {
    const pitch = cue.pitchHz ?? defaultPitch(cue.kind);
    return Math.max(1, Math.round(pitch / 25));
  }

  private getTemplate(cue: AudioCueSpec): TemplateEntry | undefined {
    const context = this.context;
    if (!context) return undefined;
    const pitchBucket = this.pitchBucket(cue);
    const key = `${cue.kind}:${pitchBucket}`;
    const existing = this.templates.get(key);
    if (existing) {
      existing.lastUsed = ++this.sequence;
      return existing;
    }

    const frequency = pitchBucket * 25;
    const duration = getAudioCueDuration(cue.kind);
    const frameCount = Math.max(1, Math.ceil(duration * 48_000));
    const bytes = frameCount * 2 * Float32Array.BYTES_PER_ELEMENT;
    const buffer = context.createBuffer(2, frameCount, 48_000);
    const left = buffer.getChannelData(0);
    const right = buffer.getChannelData(1);
    const normalizedCue = { ...cue, pitchHz: frequency, gain: 1 };
    const deterministicSeed = this.seed ^ (pitchBucket * 7919) ^ cue.kind.length;
    for (let frame = 0; frame < frameCount; frame++) {
      const [l, r] = synthesizeCueSample(normalizedCue, frame / 48_000, deterministicSeed, frame);
      left[frame] = l;
      right[frame] = r;
    }

    this.makeCacheRoom(bytes);
    if (bytes > PREVIEW_CACHE_CAP_BYTES || this.cachedBytes + bytes > PREVIEW_CACHE_CAP_BYTES) {
      return undefined;
    }
    const entry: TemplateEntry = { key, buffer, bytes, lastUsed: ++this.sequence, activeUses: 0, duration };
    this.templates.set(key, entry);
    this.cachedBytes += bytes;
    this.ledger.register(`sfx-template-${key}`, 'audio', bytes, `SFX ${key}`);
    return entry;
  }

  private makeCacheRoom(bytes: number): void {
    while (this.cachedBytes + bytes > PREVIEW_CACHE_CAP_BYTES) {
      const candidate = [...this.templates.values()]
        .filter((entry) => entry.activeUses === 0)
        .sort((a, b) => a.lastUsed - b.lastUsed)[0];
      if (!candidate) break;
      this.evictTemplate(candidate.key);
    }
  }

  private playCue(cue: AudioCueSpec, lateBy: number): void {
    const context = this.context;
    if (!context || this.muted) return;
    const template = this.getTemplate(cue);
    if (!template || lateBy >= template.duration) return;
    if (this.voices.length >= MAX_ACTIVE_VOICES) {
      const oldest = this.voices.shift();
      if (oldest) this.stopVoice(oldest);
    }

    const source = context.createBufferSource();
    const gain = context.createGain();
    source.buffer = template.buffer;
    gain.gain.value = (cue.gain ?? 0.35) * this.masterVolume;
    source.connect(gain);
    gain.connect(context.destination);
    const cachedTemplate = this.templates.get(template.key);
    if (cachedTemplate) cachedTemplate.activeUses += 1;
    const voice: ActiveVoice = {
      source,
      gain,
      cacheKey: cachedTemplate?.key,
    };
    this.voices.push(voice);
    source.onended = () => {
      const index = this.voices.indexOf(voice);
      if (index >= 0) this.voices.splice(index, 1);
      source.disconnect();
      gain.disconnect();
      const cached = voice.cacheKey ? this.templates.get(voice.cacheKey) : undefined;
      if (cached) {
        cached.activeUses = Math.max(0, cached.activeUses - 1);
        if (cached.duration > 1.5 && this.cachedBytes >= PREVIEW_CACHE_CAP_BYTES * 0.75) {
          this.evictTemplate(cached.key);
        }
      }
    };
    source.start(context.currentTime, lateBy);
  }

  private stopVoice(voice: ActiveVoice): void {
    voice.source.onended = null;
    const cached = voice.cacheKey ? this.templates.get(voice.cacheKey) : undefined;
    if (cached) cached.activeUses = Math.max(0, cached.activeUses - 1);
    try {
      voice.source.stop();
    } catch (err) {
      const isAlreadyEnded = err instanceof Error && err.name === 'InvalidStateError';
      if (!isAlreadyEnded) {
        const diag = errorToDiagnostic('AUDIO', DIAGNOSTIC_CODES.AUDIO_VOICE_STOP_FAILED, err, {
          severity: 'warning',
          prefix: 'Failed to stop active SFX voice',
        });
        console.warn(formatDiagnostic(diag));
      }
    }
    voice.source.disconnect();
    voice.gain.disconnect();
  }

  private stopVoices(): void {
    const current = this.voices.splice(0);
    for (const voice of current) this.stopVoice(voice);
  }

  private evictTemplate(key: string): void {
    const entry = this.templates.get(key);
    if (!entry || entry.activeUses > 0) return;
    this.templates.delete(key);
    this.cachedBytes = Math.max(0, this.cachedBytes - entry.bytes);
    this.ledger.release(`sfx-template-${key}`);
  }
}

function defaultPitch(kind: AudioCueSpec['kind']): number {
  switch (kind) {
    case 'kick': return 56;
    case 'pulse': return 220;
    case 'chime': return 587.33;
    case 'whoosh': return 400;
    case 'accent': return 880;
    case 'impact': return 72;
    case 'pop': return 620;
    case 'tick': return 1450;
    case 'riser': return 110;
    case 'bass_drop': return 52;
    case 'glitch': return 420;
    case 'ding': return 1046.5;
  }
}

export const SFX_PREVIEW_CACHE_CAP_BYTES = PREVIEW_CACHE_CAP_BYTES;
export const SFX_PREVIEW_MAX_VOICES = MAX_ACTIVE_VOICES;

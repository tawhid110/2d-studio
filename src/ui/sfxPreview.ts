import { getAudioCueDuration, resolveAudioCues, synthesizeCueSample } from '../core/audioCues';
import { ResourceLedger } from '../core/ledger';
import type { AudioCueSpec, SceneDocument } from '../core/schema';
import { getDocumentDuration } from '../core/evaluate';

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

export class SfxPreview {
  private context: AudioContext | null = null;
  private cues: AudioCueSpec[] = [];
  private seed = 0;
  private readonly templates = new Map<string, TemplateEntry>();
  private readonly voices: ActiveVoice[] = [];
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
    this.lastTime = 0;
    this.playing = false;
    this.cues = resolveAudioCues(doc);
    this.seed = doc.seed | 0;
    this.duration = getDocumentDuration(doc);
  }

  async setMuted(muted: boolean): Promise<void> {
    this.muted = muted;
    if (muted) {
      this.stopVoices();
    } else {
      await this.unlock();
    }
  }

  seek(time: number): void {
    this.stopVoices();
    this.lastTime = Math.max(0, time);
    this.playing = false;
  }

  sync(time: number, isPlaying: boolean): void {
    const nowTime = Math.max(0, time);
    if (this.muted || !this.context || this.context.state !== 'running') {
      if (!isPlaying) this.stopVoices();
      this.lastTime = nowTime;
      this.playing = isPlaying;
      return;
    }
    if (!isPlaying) {
      this.stopVoices();
      this.lastTime = nowTime;
      this.playing = false;
      return;
    }

    if (nowTime < this.lastTime) {
      this.fireBetween(this.lastTime, this.duration, this.duration + nowTime);
      this.fireBetween(-Number.EPSILON, nowTime, nowTime);
    } else if (this.playing) {
      this.fireBetween(this.lastTime, nowTime, nowTime);
    } else {
      this.fireBetween(this.lastTime - 0.02, nowTime, nowTime);
    }
    this.lastTime = nowTime;
    this.playing = true;
  }

  dispose(): void {
    this.stopVoices();
    for (const key of this.templates.keys()) this.evictTemplate(key);
    if (this.context && this.context.state !== 'closed') void this.context.close();
    this.context = null;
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
    if (bytes > PREVIEW_CACHE_CAP_BYTES || this.ledger.getCategoryBytes('audio') + bytes > PREVIEW_CACHE_CAP_BYTES) {
      return undefined;
    }
    const entry: TemplateEntry = { key, buffer, bytes, lastUsed: ++this.sequence, activeUses: 0, duration };
    this.templates.set(key, entry);
    this.cachedBytes += bytes;
    this.ledger.register(`sfx-template-${key}`, 'audio', bytes, `SFX ${key}`);
    return entry;
  }

  private makeCacheRoom(bytes: number): void {
    while (this.ledger.getCategoryBytes('audio') + bytes > PREVIEW_CACHE_CAP_BYTES) {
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
    gain.gain.value = cue.gain ?? 0.35;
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
        if (cached.duration > 1.5 && this.ledger.getCategoryBytes('audio') >= PREVIEW_CACHE_CAP_BYTES * 0.75) {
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
    } catch {
      // A voice may already have ended between scheduler ticks.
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

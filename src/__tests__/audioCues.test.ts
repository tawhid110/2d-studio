import { afterEach, describe, expect, it, vi } from 'vitest';

import {
  getAudioCueDuration,
  MAX_CUE_DURATION_SEC,
  resolveAudioCues,
  synthesizeCueSample,
} from '../core/audioCues';
import { ResourceLedger } from '../core/ledger';
import { validateSceneDocument, type AudioCueSpec, type SceneDocument } from '../core/schema';
import { AUDIO_CHANNELS, AUDIO_SAMPLE_RATE, synthesizeAudioChunk } from '../export/synthAudio';
import { SFX_PREVIEW_CACHE_CAP_BYTES, SFX_PREVIEW_MAX_VOICES, SfxPreview } from '../ui/sfxPreview';

const CUE_KINDS: AudioCueSpec['kind'][] = [
  'kick', 'chime', 'pulse', 'accent', 'whoosh', 'impact', 'pop', 'tick',
  'riser', 'bass_drop', 'glitch', 'ding',
];

function documentWith(audioCues: AudioCueSpec[], scenes?: SceneDocument['scenes']): SceneDocument {
  return {
    schemaVersion: 1,
    id: 'audio-test',
    title: 'Audio Test',
    width: 320,
    height: 640,
    fps: 30,
    duration: scenes?.reduce((sum, scene) => sum + scene.duration, 0) ?? 3,
    seed: 129,
    audioCues,
    scenes,
    layers: [{ id: 'audio-shape', type: 'shape', shape: 'rect', startTime: 0, endTime: 3 }],
  };
}

class MockSource {
  buffer: AudioBuffer | null = null;
  onended: (() => void) | null = null;
  stopped = false;
  startArgs: number[] = [];
  connect(): void {}
  disconnect(): void {}
  start(...args: number[]): void { this.startArgs = args; }
  stop(): void { this.stopped = true; }
  finish(): void { this.onended?.(); }
}

class MockAudioContext {
  state: AudioContextState = 'running';
  currentTime = 0;
  destination = {};
  createdBuffers = 0;
  sources: MockSource[] = [];
  sampleRate = 48_000;
  async resume(): Promise<void> { this.state = 'running'; }
  async close(): Promise<void> { this.state = 'closed'; }
  createBuffer(_channels: number, length: number, _sampleRate: number): AudioBuffer {
    this.createdBuffers += 1;
    const data = [new Float32Array(length), new Float32Array(length)];
    return {
      length,
      numberOfChannels: 2,
      sampleRate: 48_000,
      getChannelData: (channel: number) => data[channel],
    } as unknown as AudioBuffer;
  }
  createBufferSource(): AudioBufferSourceNode {
    const source = new MockSource();
    this.sources.push(source);
    return source as unknown as AudioBufferSourceNode;
  }
  createGain(): GainNode {
    return { gain: { value: 1 }, connect: vi.fn(), disconnect: vi.fn() } as unknown as GainNode;
  }
}

let activeContext: MockAudioContext | undefined;

afterEach(() => {
  vi.unstubAllGlobals();
  activeContext = undefined;
});

function mockAudioContext(): void {
  vi.stubGlobal('AudioContext', class extends MockAudioContext {
    constructor() {
      super();
      activeContext = this;
    }
  });
}

describe('shared procedural audio cues', () => {
  it('synthesizes all twelve cue kinds under the shared 2.5-second limit', () => {
    const schemaDoc = documentWith(CUE_KINDS.map((kind) => ({ t: 0, kind })));
    expect(validateSceneDocument(schemaDoc).ok).toBe(true);
    for (const kind of CUE_KINDS) {
      const duration = getAudioCueDuration(kind);
      expect(duration).toBeGreaterThan(0);
      expect(duration).toBeLessThanOrEqual(MAX_CUE_DURATION_SEC);
      const cue = { t: 0, kind } satisfies AudioCueSpec;
      const [left, right] = synthesizeCueSample(cue, duration * 0.5, 23, 100);
      expect(Number.isFinite(left)).toBe(true);
      expect(Number.isFinite(right)).toBe(true);
      expect(synthesizeCueSample(cue, duration + 0.01, 23, 100)).toEqual([0, 0]);
    }
  });

  it('resolves global and cumulative scene-local cue timestamps for shared export/preview use', () => {
    const doc = documentWith(
      [{ t: 0.2, kind: 'kick' }],
      [
        { id: 'a', duration: 2, layers: [], audioCues: [{ t: 0.4, kind: 'ding' }] },
        { id: 'b', duration: 1, layers: [], audioCues: [{ t: 0.1, kind: 'tick' }] },
      ],
    );
    expect(resolveAudioCues(doc)).toEqual([
      { t: 0.2, kind: 'kick' },
      { t: 0.4, kind: 'ding' },
      { t: 2.1, kind: 'tick' },
    ]);
  });

  it('keeps synthesis chunked as 48kHz planar stereo PCM', () => {
    const chunk = synthesizeAudioChunk(documentWith([{ t: 0, kind: 'riser' }]), 0, AUDIO_SAMPLE_RATE / 2);
    expect(chunk).toMatchObject({
      sampleRate: 48_000,
      numberOfChannels: AUDIO_CHANNELS,
      numberOfFrames: 24_000,
      durationSec: 0.5,
    });
    expect(chunk.planarData).toHaveLength(48_000);
    expect(chunk.planarData.byteLength).toBe(AUDIO_SAMPLE_RATE * AUDIO_CHANNELS * 0.5 * Float32Array.BYTES_PER_ELEMENT);
  });
});

describe('live SFX preview memory and voice policy', () => {
  it('deduplicates templates by kind and pitch bucket', async () => {
    mockAudioContext();
    const ledger = new ResourceLedger();
    const preview = new SfxPreview(ledger);
    preview.setDocument(documentWith([
      { t: 0, kind: 'ding', pitchHz: 440 },
      { t: 0.05, kind: 'ding', pitchHz: 444 },
    ]));
    await preview.unlock();
    preview.sync(0, true);
    preview.sync(0.06, true);
    expect(activeContext?.createdBuffers).toBe(1);
    expect(ledger.getCategoryBytes('audio')).toBeGreaterThan(0);
    preview.dispose();
    expect(ledger.getCategoryBytes('audio')).toBe(0);
  });

  it('keeps cached templates within 6MB and evicts long templates on end under pressure', async () => {
    mockAudioContext();
    const ledger = new ResourceLedger();
    const preview = new SfxPreview(ledger);
    preview.setDocument(documentWith(Array.from({ length: 7 }, (_, index) => ({
      t: 0,
      kind: 'riser' as const,
      pitchHz: 100 + index * 100,
    }))));
    await preview.unlock();
    preview.sync(0, true);
    expect(ledger.getCategoryBytes('audio')).toBeLessThanOrEqual(SFX_PREVIEW_CACHE_CAP_BYTES);
    expect(ledger.getCategoryBytes('audio')).toBeGreaterThan(SFX_PREVIEW_CACHE_CAP_BYTES * 0.75);
    const bytesBeforeEnd = ledger.getCategoryBytes('audio');
    activeContext?.sources[0].finish();
    expect(ledger.getCategoryBytes('audio')).toBeLessThan(bytesBeforeEnd);
    preview.dispose();
  });

  it('caps active voices at twelve and stops voices on pause', async () => {
    mockAudioContext();
    const preview = new SfxPreview(new ResourceLedger());
    preview.setDocument(documentWith(Array.from({ length: 13 }, () => ({ t: 0, kind: 'tick' as const }))));
    await preview.unlock();
    preview.sync(0, true);
    expect(SFX_PREVIEW_MAX_VOICES).toBe(12);
    expect(activeContext?.sources.filter((source) => source.stopped)).toHaveLength(1);
    preview.sync(0.01, false);
    expect(activeContext?.sources.every((source) => source.stopped)).toBe(true);
    preview.dispose();
  });

  it('handles playback wrap and seeking without repeating cues from skipped time', async () => {
    mockAudioContext();
    const preview = new SfxPreview(new ResourceLedger());
    preview.setDocument(documentWith([
      { t: 0.8, kind: 'ding' },
      { t: 1.4, kind: 'ding' },
      { t: 2, kind: 'ding' },
      { t: 2.95, kind: 'ding' },
    ]));
    await preview.unlock();
    preview.sync(0, true);
    preview.sync(0.75, true);
    preview.sync(0.9, true);
    expect(activeContext?.sources).toHaveLength(1);
    preview.sync(0.05, true);
    expect(activeContext?.sources).toHaveLength(3);
    preview.seek(2);
    preview.sync(2.01, true);
    expect(activeContext?.sources).toHaveLength(4);
    preview.sync(2.02, false);
    expect(activeContext?.sources.every((source) => source.stopped)).toBe(true);
    preview.dispose();
  });
});

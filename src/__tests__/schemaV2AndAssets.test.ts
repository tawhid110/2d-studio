import { describe, expect, it, vi } from 'vitest';

import { resolveAudioCues } from '../core/audioCues';
import { evalSceneAt } from '../core/evaluate';
import { checkSceneLayout } from '../core/layoutChecker';
import {
  ResourceLedger,
  estimateImageBitmapBytes,
  type CloseableBitmap,
} from '../core/ledger';
import {
  SCENE_SCHEMA_VERSION,
  migrateSceneDocument,
  validateSceneDocument,
  type SceneDocument,
} from '../core/schema';
import { decompileToDsl, parseDsl } from '../dsl';
import { AUDIO_SAMPLE_RATE, synthesizeAudioChunk, type DecodedAudioPcm } from '../export/synthAudio';

function makeV1SingleSceneDoc(): SceneDocument {
  return {
    schemaVersion: 1,
    id: 'legacy-single',
    title: 'Legacy V1 Single',
    width: 1080,
    height: 1920,
    fps: 30,
    duration: 3,
    seed: 123,
    camera: { zoom: 1.05, rotation: 0.02 },
    transitionIn: { type: 'fade', durationSec: 0.3 },
    theme: 'terminal_dark',
    audioCues: [{ t: 0.2, kind: 'ding', gain: 0.4 }],
    layers: [
      {
        id: 'bg',
        type: 'background',
        transform: { x: 0, y: 0 },
        startTime: 0,
        endTime: 3,
        style: 'dot_matrix',
        colors: ['#0A0D12', '#111827'],
      },
      {
        id: 'stack-1',
        type: 'stack',
        x: 0.5,
        y: 0.5,
        startTime: 0,
        endTime: 3,
        width: 0.8,
        height: 0.4,
        direction: 'column',
        align: 'center',
        gap: 0.04,
        children: [
          {
            id: 'card',
            type: 'shape',
            transform: { x: 0.5, y: 0.5 },
            startTime: 0,
            endTime: 3,
            shape: 'rect',
            width: 0.6,
            height: 0.12,
            cornerRadius: 16,
            fill: '#22D3EE',
          },
        ],
      },
    ],
  };
}

function makeV1MultiSceneDoc(): SceneDocument {
  return {
    schemaVersion: 1,
    id: 'legacy-multi',
    title: 'Legacy V1 Multi',
    width: 1080,
    height: 1920,
    fps: 30,
    seed: 77,
    theme: 'paper_editorial',
    scenes: [
      {
        id: 'intro',
        duration: 2,
        background: '#F4F1EA',
        camera: { zoom: 1.0 },
        audioCues: [{ t: 0.1, kind: 'pop', gain: 0.35 }],
        layers: [
          {
            id: 't1',
            type: 'text',
            transform: { x: 540, y: 900 },
            text: 'Scene One',
            fontFamily: 'Space Grotesk',
            fontSize: 64,
            maxWidth: 800,
            startTime: 0,
            endTime: 2,
            color: '#111111',
          },
        ],
      },
      {
        id: 'outro',
        duration: 2,
        transitionIn: { type: 'wipe_left', durationSec: 0.3 },
        audioCues: [{ t: 0.2, kind: 'chime', gain: 0.4 }],
        layers: [
          {
            id: 't2',
            type: 'text',
            transform: { x: 540, y: 960 },
            text: 'Scene Two',
            fontFamily: 'Space Grotesk',
            fontSize: 64,
            maxWidth: 800,
            startTime: 0,
            endTime: 2,
            color: '#111111',
          },
        ],
      },
    ],
  };
}

describe('Phase 2: Schema v2 lossless migration, visible flag, images, ledger & audioTracks', () => {
  it('losslessly migrates v1 single-scene and multi-scene docs to v2 without mutating inputs', () => {
    const singleV1 = makeV1SingleSceneDoc();
    const migratedSingle = migrateSceneDocument(singleV1) as SceneDocument;
    expect(singleV1.schemaVersion).toBe(1);
    expect(migratedSingle.schemaVersion).toBe(SCENE_SCHEMA_VERSION);
    expect(migratedSingle.masterVolume ?? 1).toBe(1);
    expect(migratedSingle.layers?.length).toBe(2);
    expect(migratedSingle.camera?.zoom).toBe(1.05);
    expect(validateSceneDocument(singleV1).ok).toBe(true);
    expect(validateSceneDocument(migratedSingle).ok).toBe(true);

    const multiV1 = makeV1MultiSceneDoc();
    const migratedMulti = migrateSceneDocument(multiV1) as SceneDocument;
    expect(multiV1.schemaVersion).toBe(1);
    expect(migratedMulti.schemaVersion).toBe(SCENE_SCHEMA_VERSION);
    expect(migratedMulti.scenes?.length).toBe(2);
    expect(validateSceneDocument(multiV1).ok).toBe(true);
    expect(resolveAudioCues(multiV1)).toHaveLength(2);
    expect(resolveAudioCues(migratedMulti)).toEqual(resolveAudioCues(multiV1));

    const frame = evalSceneAt(multiV1, 2.5);
    expect(frame.layers.some((l) => l.id === 't2')).toBe(true);
  });

  it('skips visible: false layers in evalSceneAt, layoutChecker, and active face budget', () => {
    const dsl = `
VIDEO 1080x1920 "Visibility Test" fps=30 theme=terminal_dark
SCENE "s1" duration=2.5 hideCaptionBar=true
  TEXT "Shown" id=shown_txt x=0.5 y=0.5 fontSize=0.05 color="#FFFFFF"
  TEXT "Hidden Offscreen" id=hidden_txt x=0.5 y=0.98 fontSize=0.06 color="#FFFFFF" visible=false
  SOLID25D id=hidden_solid primitive=sphere x=0.5 y=0.5 size=0.25 color="#38BDF8" visible=false
`;
    const parsed = parseDsl(dsl);
    expect(parsed.ok).toBe(true);
    expect(parsed.doc).toBeDefined();
    const doc = parsed.doc!;
    expect(validateSceneDocument(doc).ok).toBe(true);

    const evaluated = evalSceneAt(doc, 0.5);
    expect(evaluated.layers.some((l) => l.id === 'shown_txt')).toBe(true);
    expect(evaluated.layers.some((l) => l.id === 'hidden_txt')).toBe(false);
    expect(evaluated.layers.some((l) => l.id === 'hidden_solid')).toBe(false);

    const layoutDiags = checkSceneLayout(doc);
    expect(layoutDiags.some((d) => d.nodeId === 'hidden_txt')).toBe(false);
  });

  it('parses, decompiles, evaluates, and warns on missing assets for IMAGE layers', () => {
    const dsl = `
VIDEO 1080x1920 "Image Test" fps=30 theme=terminal_dark
SCENE "s1" duration=3.0 hideCaptionBar=true
  IMAGE id=hero_img asset=logo_png x=0.5 y=0.45 w=0.55 h=0.32 fit=contain radius=0.03
`;
    const parsed = parseDsl(dsl);
    expect(parsed.ok).toBe(true);
    const doc = parsed.doc!;
    expect(validateSceneDocument(doc).ok).toBe(true);

    const frame = evalSceneAt(doc, 1.0);
    const imgLayer = frame.layers.find((l) => l.id === 'hero_img');
    expect(imgLayer?.type).toBe('image');
    if (imgLayer?.type === 'image') {
      expect(imgLayer.assetId).toBe('logo_png');
      expect(imgLayer.fit).toBe('contain');
      expect(imgLayer.width).toBeCloseTo(1080 * 0.55, 1);
      expect(imgLayer.height).toBeCloseTo(1920 * 0.32, 1);
    }

    // Without uploaded asset -> structured LAYOUT_MISSING_ASSET warning
    const missingDiags = checkSceneLayout(doc, { availableAssetIds: new Set() });
    expect(missingDiags.some((d) => d.code === 'LAYOUT_MISSING_ASSET' && d.nodeId === 'hero_img')).toBe(
      true,
    );

    // Once asset is uploaded -> warning clears
    const presentDiags = checkSceneLayout(doc, { availableAssetIds: new Set(['logo_png']) });
    expect(presentDiags.some((d) => d.code === 'LAYOUT_MISSING_ASSET')).toBe(false);

    // Round-trip decompile -> parse preserves IMAGE directive
    const roundTripDsl = decompileToDsl(doc);
    expect(roundTripDsl).toContain('IMAGE');
    expect(roundTripDsl).toContain('asset="logo_png"');
    const reparsed = parseDsl(roundTripDsl);
    expect(reparsed.ok).toBe(true);
  });

  it('tracks ImageBitmap bytes in ResourceLedger and invokes .close() on eviction and clear', () => {
    const ledger = new ResourceLedger(64);
    expect(estimateImageBitmapBytes(100, 200)).toBe(100 * 200 * 4);

    const closeA = vi.fn();
    const closeB = vi.fn();
    const closeC = vi.fn();
    const bmpA: CloseableBitmap = { width: 256, height: 128, close: closeA };
    const bmpB: CloseableBitmap = { width: 512, height: 512, close: closeB };
    const bmpC: CloseableBitmap = { width: 64, height: 64, close: closeC };

    ledger.registerImageBitmap('img-1', bmpA);
    expect(ledger.getCategoryBytes('imageBitmap')).toBe(256 * 128 * 4);

    // Replacing existing ID closes prior bitmap
    ledger.registerImageBitmap('img-1', bmpB);
    expect(closeA).toHaveBeenCalledTimes(1);
    expect(ledger.getCategoryBytes('imageBitmap')).toBe(512 * 512 * 4);

    // Release closes active bitmap
    ledger.release('img-1');
    expect(closeB).toHaveBeenCalledTimes(1);
    expect(ledger.getCategoryBytes('imageBitmap')).toBe(0);

    // Clear closes remaining bitmaps
    ledger.registerImageBitmap('img-2', bmpC);
    ledger.clear();
    expect(closeC).toHaveBeenCalledTimes(1);
    expect(ledger.getTotalBytes()).toBe(0);
  });

  it('parses AUDIO_TRACK, mixes PCM underneath procedural cues, scales masterVolume, and soft-limits <= 0.95', () => {
    const dsl = `
VIDEO 1080x1920 "Audio Track Mix" fps=30 theme=terminal_dark masterVolume=0.8
AUDIO_TRACK id=bgm asset=bed_loop start=0.2 offset=0 duration=2.0 volume=0.9 fadeIn=0.1 fadeOut=0.1 loop=true
SCENE "s1" duration=2.5 hideCaptionBar=true
  SFX t=0.5 kind=impact volume=0.9
  TEXT "Audio Mix" x=0.5 y=0.5 fontSize=0.06 color="#FFFFFF"
`;
    const parsed = parseDsl(dsl);
    expect(parsed.ok).toBe(true);
    const doc = parsed.doc!;
    expect(doc.masterVolume).toBeCloseTo(0.8, 3);
    expect(doc.audioTracks).toHaveLength(1);
    expect(doc.audioTracks?.[0].assetId).toBe('bed_loop');
    expect(validateSceneDocument(doc).ok).toBe(true);

    // Round-trip decompile includes masterVolume and AUDIO_TRACK
    const roundTrip = decompileToDsl(doc);
    expect(roundTrip).toContain('masterVolume=0.8');
    expect(roundTrip).toContain('AUDIO_TRACK');
    expect(parseDsl(roundTrip).ok).toBe(true);

    // Create a hot (+4.0 amplitude) PCM track to prove soft limiter holds ceiling <= 0.95
    const sampleCount = AUDIO_SAMPLE_RATE; // 1 second
    const hotLeft = new Float32Array(sampleCount).fill(4.0);
    const hotRight = new Float32Array(sampleCount).fill(-4.0);
    const audioAssets = new Map<string, DecodedAudioPcm>([
      ['bed_loop', { sampleRate: AUDIO_SAMPLE_RATE, left: hotLeft, right: hotRight }],
    ]);

    const chunkWithTrack = synthesizeAudioChunk(
      doc,
      Math.round(0.45 * AUDIO_SAMPLE_RATE),
      AUDIO_SAMPLE_RATE / 2,
      AUDIO_SAMPLE_RATE,
      audioAssets,
    );
    const chunkWithoutTrack = synthesizeAudioChunk(
      doc,
      Math.round(0.45 * AUDIO_SAMPLE_RATE),
      AUDIO_SAMPLE_RATE / 2,
      AUDIO_SAMPLE_RATE,
    );

    // Track actually altered the mixed audio
    let maxDiff = 0;
    let maxAbs = 0;
    for (let i = 0; i < chunkWithTrack.planarData.length; i++) {
      const sample = chunkWithTrack.planarData[i];
      maxAbs = Math.max(maxAbs, Math.abs(sample));
      maxDiff = Math.max(maxDiff, Math.abs(sample - chunkWithoutTrack.planarData[i]));
    }
    expect(maxDiff).toBeGreaterThan(0.2);
    expect(maxAbs).toBeLessThanOrEqual(0.95);

    // masterVolume = 0 produces silence
    const mutedDoc: SceneDocument = { ...doc, masterVolume: 0 };
    const mutedChunk = synthesizeAudioChunk(mutedDoc, 0, 4096, AUDIO_SAMPLE_RATE, audioAssets);
    let mutedPeak = 0;
    for (let i = 0; i < mutedChunk.planarData.length; i++) {
      mutedPeak = Math.max(mutedPeak, Math.abs(mutedChunk.planarData[i]));
    }
    expect(mutedPeak).toBe(0);
  });
});

import { describe, expect, it } from 'vitest';

import { parseDsl } from '../dsl/parser';
import { decodeRemixHash, encodeRemixHash } from '../features/share';
import {
  addSceneToDsl,
  appendSfxToDsl,
  deleteSceneFromDsl,
  duplicateSceneInDsl,
  insertDslSnippet,
  reorderSceneInDsl,
  splitDslIntoScenes,
  updateSceneDurationInDsl,
  updateSceneMetaInDsl,
} from '../features/studio';
import {
  extractTimelineModel,
  generateKineticCaptionDsl,
  resolveActiveSceneAtTime,
} from '../features/timeline';

const SAMPLE_DSL = `VIDEO 1080x1920 "Mobile Reel" fps=30
SCENE "Intro" duration=3.0 backdrop=solid colors="#0F172A"
  TEXT "Hello Phone" x=0.5 y=0.4 fontSize=0.05 color="#FFFFFF"
  ICON rocket x=0.5 y=0.6 size=0.14 color="#F59E0B"
SCENE "Outro" duration=2.0 backdrop=solid colors="#1E293B"
  TEXT "Done" x=0.5 y=0.5 fontSize=0.05 color="#38BDF8"`;

describe('2D Forge v2 studio, timeline, and share utilities', () => {
  it('splits, adds, updates, duplicates, reorders, and deletes scenes cleanly', () => {
    const initial = splitDslIntoScenes(SAMPLE_DSL);
    expect(initial.scenes).toHaveLength(2);
    expect(initial.totalDuration).toBe(5);

    const added = addSceneToDsl(SAMPLE_DSL, '9:16');
    expect(added.newSceneIndex).toBe(2);

    const updated = updateSceneMetaInDsl(added.nextSource, 2, {
      duration: 4.5,
      transition: 'wipe_left',
      backdrop: 'dot_matrix',
      theme: 'warm_sunset',
    });
    const dup = duplicateSceneInDsl(updated, 2);
    const reordered = reorderSceneInDsl(dup.nextSource, 3, 1);
    const trimmed = deleteSceneFromDsl(reordered.nextSource, 1);

    const parsed = parseDsl(trimmed.nextSource);
    expect(parsed.errors).toEqual([]);
    expect(parsed.ok).toBe(true);
    expect(parsed.doc?.scenes).toHaveLength(3);
  });

  it('inserts block and inline DSL snippets cleanly around cursor selection', () => {
    const inline = insertDslSnippet('TEXT "Hi" x=0.5', 15, 15, 'enter=pop', false);
    expect(inline.nextSource).toBe('TEXT "Hi" x=0.5 enter=pop');

    const block = insertDslSnippet('VIDEO 1080x1920 "Test"', 22, 22, 'ICON bolt x=0.5 y=0.5', true);
    expect(block.nextSource).toBe('VIDEO 1080x1920 "Test"\nICON bolt x=0.5 y=0.5');
  });

  it('stamps SFX beat cues and adjusts scene duration in DSL', () => {
    const withBeat = appendSfxToDsl(SAMPLE_DSL, 1, 0.75, 'bass_drop', 0.55);
    expect(withBeat).toContain('SFX t=0.75 kind=bass_drop volume=0.55');

    const resized = updateSceneDurationInDsl(withBeat, 0, 4.5);
    expect(resized).toContain('SCENE "Intro" duration=4.5');

    const parsed = parseDsl(resized);
    expect(parsed.errors).toEqual([]);
    expect(parsed.ok).toBe(true);
  });

  it('extracts multi-scene timeline model and generates valid kinetic captions DSL', () => {
    const parsed = parseDsl(SAMPLE_DSL);
    expect(parsed.doc).toBeTruthy();
    const model = extractTimelineModel(parsed.doc!);
    expect(model.totalDuration).toBeCloseTo(5.0, 2);
    expect(model.scenes).toHaveLength(2);
    expect(resolveActiveSceneAtTime(model, 3.6)).toEqual({
      sceneIndex: 1,
      localTimeSec: expect.closeTo(0.6, 3),
    });

    const captions = generateKineticCaptionDsl('Ship crisp motion straight from your phone', 3.0);
    expect(captions.split('\n').length).toBe(4);
    const captionScript = `${SAMPLE_DSL}\n${captions}`;
    const captionParsed = parseDsl(captionScript);
    expect(captionParsed.errors).toEqual([]);
    expect(captionParsed.ok).toBe(true);
  });

  it('round-trips UTF-8 DSL scripts (including Bangla & emoji) via remix URL hashes', () => {
    const utf8Dsl = 'VIDEO 1080x1920 "বাংলা Reel 🚀" fps=30\nTEXT "এখনই লঞ্চ করো!" x=0.5 y=0.5';
    const hash = encodeRemixHash(utf8Dsl);
    expect(hash.startsWith('#remix=')).toBe(true);
    expect(decodeRemixHash(hash)).toBe(utf8Dsl);
    expect(decodeRemixHash('#other=123')).toBeNull();
  });
});

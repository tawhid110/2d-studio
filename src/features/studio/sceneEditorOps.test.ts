import { describe, expect, it } from 'vitest';

import { parseDsl } from '../../dsl/parser';
import {
  addSceneToDsl,
  deleteSceneFromDsl,
  duplicateSceneInDsl,
  getSceneStartTimeSec,
  mapScriptLineToScene,
  reorderSceneInDsl,
  splitDslIntoScenes,
  updateSceneBodyInDsl,
  updateSceneMetaInDsl,
} from './sceneEditorOps';

const MULTI_SCENE_DSL = `VIDEO 1080x1920 "Reel" fps=30 theme=dark_slate
SCENE "Intro" duration=3.0 theme=dark_slate backdrop=gradient_mesh colors="#0F172A,#1E293B" transition=fade
  TEXT "First Scene" x=0.5 y=0.5 fontSize=0.05 color="#F8FAFC"
SCENE "Outro" duration=2.5 theme=terminal_dark backdrop=dot_matrix transition=wipe_left
  TEXT "Second Scene" x=0.5 y=0.5 fontSize=0.05 color="#38BDF8"`;

describe('sceneEditorOps', () => {
  it('parses multi-scene script and computes total duration & scene start offsets', () => {
    const model = splitDslIntoScenes(MULTI_SCENE_DSL);
    expect(model.scenes).toHaveLength(2);
    expect(model.totalDuration).toBe(5.5);
    expect(model.scenes[0].title).toBe('Intro');
    expect(model.scenes[0].duration).toBe(3.0);
    expect(model.scenes[0].backdrop).toBe('gradient_mesh');
    expect(model.scenes[0].theme).toBe('dark_slate');
    expect(model.scenes[1].transition).toBe('wipe_left');
    expect(model.scenes[1].backdrop).toBe('dot_matrix');
    expect(getSceneStartTimeSec(model, 0)).toBe(0);
    expect(getSceneStartTimeSec(model, 1)).toBe(3.0);
  });

  it('appends a new valid scene and accumulates total duration', () => {
    const { nextSource, newSceneIndex } = addSceneToDsl(MULTI_SCENE_DSL, '9:16');
    expect(newSceneIndex).toBe(2);
    const model = splitDslIntoScenes(nextSource);
    expect(model.scenes).toHaveLength(3);
    expect(model.totalDuration).toBe(8.5);
    const parsed = parseDsl(nextSource);
    expect(parsed.ok).toBe(true);
    expect(parsed.errors).toEqual([]);
    expect(parsed.doc?.scenes).toHaveLength(3);
  });

  it('updates duration, transition, backdrop, and theme cleanly while clearing stale colors', () => {
    const updated = updateSceneMetaInDsl(MULTI_SCENE_DSL, 0, {
      duration: 4.5,
      transition: 'zoom_punch',
      backdrop: 'paper_grid',
      theme: 'warm_sunset',
    });
    const model = splitDslIntoScenes(updated);
    expect(model.scenes[0].duration).toBe(4.5);
    expect(model.scenes[0].transition).toBe('zoom_punch');
    expect(model.scenes[0].backdrop).toBe('paper_grid');
    expect(model.scenes[0].theme).toBe('warm_sunset');
    expect(model.scenes[0].headerLine).not.toContain('colors=');
    const parsed = parseDsl(updated);
    expect(parsed.ok).toBe(true);
    expect(parsed.errors).toEqual([]);
  });

  it('edits only the targeted scene body without disturbing others', () => {
    const updated = updateSceneBodyInDsl(
      MULTI_SCENE_DSL,
      1,
      'TEXT "Updated S2" x=0.5 y=0.5 fontSize=0.06 color="#F59E0B"',
    );
    expect(updated).toContain('TEXT "First Scene"');
    expect(updated).toContain('TEXT "Updated S2"');
    expect(updated).not.toContain('TEXT "Second Scene"');
    expect(parseDsl(updated).ok).toBe(true);
  });

  it('duplicates, reorders, and deletes scenes while keeping DSL valid', () => {
    const dup = duplicateSceneInDsl(MULTI_SCENE_DSL, 0);
    expect(dup.newSceneIndex).toBe(1);
    expect(splitDslIntoScenes(dup.nextSource).scenes).toHaveLength(3);

    const reordered = reorderSceneInDsl(dup.nextSource, 2, 0);
    expect(reordered.nextActiveIndex).toBe(0);
    expect(splitDslIntoScenes(reordered.nextSource).scenes[0].title).toBe('Outro');

    const deleted = deleteSceneFromDsl(reordered.nextSource, 0);
    expect(splitDslIntoScenes(deleted.nextSource).scenes).toHaveLength(2);

    const parsed = parseDsl(deleted.nextSource);
    expect(parsed.ok).toBe(true);
    expect(parsed.errors).toEqual([]);
  });

  it('handles headerless single-scene DSL and promotes cleanly when adding S2', () => {
    const bare = 'TEXT "Quick Test" x=0.5 y=0.5 fontSize=0.06 color="#FFFFFF"';
    const model = splitDslIntoScenes(bare);
    expect(model.scenes).toHaveLength(1);
    expect(model.scenes[0].hasExplicitSceneHeader).toBe(false);

    const added = addSceneToDsl(bare, '9:16');
    expect(added.newSceneIndex).toBe(1);
    const parsed = parseDsl(added.nextSource);
    expect(parsed.ok).toBe(true);
    expect(parsed.doc?.scenes).toHaveLength(2);
  });

  it('ignores SCENE words inside fenced CODE_BLOCK and maps error lines accurately', () => {
    const withCodeBlock = `VIDEO 1080x1920 "Code Demo" fps=30
SCENE "Code" duration=3.0 theme=dark_slate backdrop=solid
  CODE_BLOCK ts x=0.5 y=0.5
\`\`\`
SCENE "Not a real scene"
\`\`\`
SCENE "End" duration=2.0 theme=dark_slate backdrop=solid
  TEXT "Bye" x=0.5 y=0.5`;

    const model = splitDslIntoScenes(withCodeBlock);
    expect(model.scenes).toHaveLength(2);
    const mapped = mapScriptLineToScene(withCodeBlock, 8);
    expect(mapped).toEqual({ mode: 'scenes', sceneIndex: 1, localLine: 1 });
  });

  it('preserves inline comments when updating scene header attributes', () => {
    const commented = `VIDEO 1080x1920 "Test"
SCENE "Intro" duration=3.0 backdrop=solid // opening hook
  TEXT "Hi" x=0.5 y=0.5`;
    const updated = updateSceneMetaInDsl(commented, 0, { transition: 'wipe_up' });
    expect(updated).toContain('transition=wipe_up // opening hook');
    expect(parseDsl(updated).ok).toBe(true);
  });
});

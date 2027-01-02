import { describe, expect, it } from 'vitest';

import { evalSceneAt } from '../core/evaluate';
import type { LayerSpec, SceneDocument, SceneSegment, ShapeLayerSpec } from '../core/schema';
import { validateSceneDocument } from '../core/schema';
import { synthesizeAudioChunk } from '../export/synthAudio';
import { DEMO_TECH_EXPLAIN } from '../demos/demoTechExplain';

function shape(id: string, startTime = 0, endTime = 3): ShapeLayerSpec {
  return {
    id,
    type: 'shape',
    shape: 'rect',
    startTime,
    endTime,
    width: 100,
    height: 80,
    fill: '#fff',
    transform: { x: 0, y: 0, opacity: 1 },
  };
}

function fixture(scenes: SceneSegment[], duration?: number): SceneDocument {
  return {
    ...DEMO_TECH_EXPLAIN,
    duration: duration ?? scenes.reduce((sum, scene) => sum + scene.duration, 0),
    audioCues: [],
    layers: [],
    scenes,
  };
}

function quantize(value: unknown): unknown {
  if (typeof value === 'number') return Math.round(value * 100) / 100;
  if (Array.isArray(value)) return value.map(quantize);
  if (typeof value === 'object' && value !== null) {
    return Object.fromEntries(Object.entries(value).map(([key, child]) => [key, quantize(child)]));
  }
  return value;
}

function planeLayers(count: number): LayerSpec[] {
  return Array.from({ length: count }, (_, i) => ({
    id: `plane-${i}`,
    type: 'plane25d' as const,
    startTime: 0,
    endTime: 3,
    width: 200,
    height: 100,
    tiltX: 0,
    tiltY: 0,
    fill: '#000',
    stroke: '#fff',
    gridDivisions: 6,
  }));
}

describe('sequencing and group/stack layout', () => {
  it('keeps legacy single-scene documents valid and evaluates them', () => {
    const result = validateSceneDocument(DEMO_TECH_EXPLAIN);
    expect(result.ok).toBe(true);
    expect(evalSceneAt(DEMO_TECH_EXPLAIN, 4.5).layers.length).toBeGreaterThan(0);
  });

  it('stitches local scene time, frozen head-blend transitions, and cuts', () => {
    const scenes: SceneSegment[] = [
      { id: 's1', duration: 3, layers: [shape('first')] },
      {
        id: 's2',
        duration: 3,
        transitionIn: { type: 'fade', durationSec: 0.5 },
        layers: [shape('second')],
      },
    ];
    const doc = fixture(scenes);
    expect(validateSceneDocument(doc).ok).toBe(true);
    const atHalf = evalSceneAt(doc, 0.5);
    expect(atHalf.sceneId).toBe('s1');
    expect(atHalf.time).toBe(0.5);
    const blend = evalSceneAt(doc, 3.15);
    expect(blend.sceneId).toBe('s2');
    expect(blend.sceneTime).toBeCloseTo(0.15);
    expect(blend.transition?.outgoing.sceneId).toBe('s1');
    expect(blend.transition?.outgoing.time).toBe(3);
    expect(blend.transition?.progress).toBeGreaterThan(0);
    expect(blend.transition?.progress).toBeLessThan(1);
    expect(evalSceneAt(doc, 8.5).time).toBe(6);

    const cutDoc = fixture([scenes[0], { ...scenes[1], transitionIn: { type: 'cut', durationSec: 0.5 } }]);
    expect(evalSceneAt(cutDoc, 3).transition).toBeUndefined();

    const derivedDurationDoc = fixture(scenes);
    delete derivedDurationDoc.duration;
    expect(validateSceneDocument(derivedDurationDoc).ok).toBe(true);
    expect(evalSceneAt(derivedDurationDoc, 8.5).duration).toBe(6);
  });

  it('produces deterministic sampled frames independent of seek order', () => {
    const doc = fixture([
      { id: 's1', duration: 3, layers: [shape('first')] },
      { id: 's2', duration: 3, transitionIn: { type: 'wipe_left', durationSec: 0.4 }, layers: [shape('second')] },
    ]);
    const times = [0.5, 3.15, 5];
    const expected = times.map((time) => quantize(evalSceneAt(doc, time)));
    expect(expected).toMatchSnapshot('6s two-scene fixture');
    for (const time of [...times].reverse()) evalSceneAt(doc, time);
    expect(times.map((time) => quantize(evalSceneAt(doc, time)))).toEqual(expected);
    expect(quantize(evalSceneAt(doc, 8.5))).toMatchObject({ time: 6, duration: 6 });
  });

  it('composes group time offset, normalized child placement, and inherited opacity', () => {
    const child = shape('child');
    child.width = 0.1;
    child.height = 0.05;
    child.startTime = 0.25;
    child.transform = { x: 0.1, y: 0.05, opacity: 0.5 };
    const group: LayerSpec = {
      id: 'group',
      type: 'group',
      x: 0.5,
      y: 0.5,
      width: 0.5,
      height: 0.4,
      opacity: 0.5,
      timeOffset: 0.2,
      startTime: 0,
      endTime: 3,
      children: [child],
    };
    const doc = fixture([{ id: 'g', duration: 3, layers: [group] }]);
    const tooEarly = evalSceneAt(doc, 0.3).layers[0];
    expect(tooEarly.type).toBe('group');
    if (tooEarly.type === 'group') expect(tooEarly.children).toHaveLength(0);
    const frame = evalSceneAt(doc, 0.5);
    const evaluatedGroup = frame.layers[0];
    expect(evaluatedGroup.type).toBe('group');
    if (evaluatedGroup.type === 'group') {
      // Child x=0.1 inside group w=0.5 (540px on 1080 stage): (0.1 - 0.5) * 540 = -216px
      expect(evaluatedGroup.children[0].transform.x).toBeCloseTo(-216);
      expect(evaluatedGroup.children[0].transform.opacity).toBeCloseTo(0.25);
      // World center = 540 - 216 = 324px, width = 54px -> left edge 297 / 1080 = 0.275
      expect(evaluatedGroup.children[0].bounds?.x).toBeCloseTo(0.275, 3);
    }
  });

  it('positions row stack children from normalized basis, gap, and padding', () => {
    const a = { ...shape('a'), layout: { basis: 0.2 } };
    const b = { ...shape('b'), layout: { basis: 0.2 } };
    a.width = b.width = 0.1;
    a.height = b.height = 0.05;
    const stack: LayerSpec = {
      id: 'stack',
      type: 'stack',
      x: 0.5,
      y: 0.5,
      width: 0.6,
      height: 0.2,
      direction: 'row',
      gap: 0.02,
      padding: 0.01,
      align: 'center',
      justify: 'center',
      startTime: 0,
      endTime: 3,
      children: [a, b],
    };
    const result = evalSceneAt(fixture([{ id: 'stack-scene', duration: 3, layers: [stack] }]), 1).layers[0];
    expect(result.type).toBe('stack');
    if (result.type === 'stack') {
      expect(result.children).toHaveLength(2);
      expect(result.children[1].transform.x).toBeGreaterThan(result.children[0].transform.x);
    }

    const column: LayerSpec = {
      ...stack,
      id: 'column-stack',
      direction: 'column',
      justify: 'end',
      align: 'stretch',
      children: [a, b],
    };
    const columnResult = evalSceneAt(fixture([{ id: 'column-scene', duration: 3, layers: [column] }]), 1).layers[0];
    expect(columnResult.type).toBe('stack');
    if (columnResult.type === 'stack') {
      expect(columnResult.children[1].transform.y).toBeGreaterThan(columnResult.children[0].transform.y);
    }

    const wrapping: LayerSpec = {
      ...stack,
      id: 'wrapping-stack',
      wrap: true,
      children: [
        { ...a, layout: { basis: 0.4 } },
        { ...b, layout: { basis: 0.4 } },
      ],
    };
    const wrapped = evalSceneAt(fixture([{ id: 'wrap-scene', duration: 3, layers: [wrapping] }]), 1).layers[0];
    expect(wrapped.type).toBe('stack');
    if (wrapped.type === 'stack') {
      expect(wrapped.children[1].transform.y).not.toBe(wrapped.children[0].transform.y);
    }
  });

  it('centers column stack children horizontally using stack width (not height) on portrait stages', () => {
    const a = { ...shape('col-a'), width: 0.25, height: 0.08, layout: { basis: 0.12, minWidth: 0.25 } };
    const b = { ...shape('col-b'), width: 0.35, height: 0.08, layout: { basis: 0.12, minWidth: 0.35 } };
    const columnStack: LayerSpec = {
      id: 'centered-col',
      type: 'stack',
      x: 0.5,
      y: 0.5,
      width: 0.7,
      height: 0.5,
      direction: 'column',
      gap: 0.03,
      padding: 0.02,
      align: 'center',
      justify: 'center',
      startTime: 0,
      endTime: 3,
      children: [a, b],
    };
    // Portrait stage 1080x1920: width != height, so subtracting height/2 previously broke x centering
    const frame = evalSceneAt(fixture([{ id: 'col-center-scene', duration: 3, layers: [columnStack] }]), 1);
    const evaluated = frame.layers[0];
    expect(evaluated.type).toBe('stack');
    if (evaluated.type === 'stack') {
      expect(evaluated.children).toHaveLength(2);
      for (const child of evaluated.children) {
        // Local x inside a centered column stack must be 0
        expect(child.transform.x).toBeCloseTo(0, 3);
        // Normalized bounds center X must equal stack.x (0.5)
        const centerX = (child.bounds?.x ?? 0) + (child.bounds?.width ?? 0) / 2;
        expect(centerX).toBeCloseTo(0.5, 2);
      }
      expect(evaluated.children[1].transform.y).toBeGreaterThan(evaluated.children[0].transform.y);
    }
  });

  it('validates duration, nesting, clip dimensions, and active face limits', () => {
    const scenes: SceneSegment[] = [
      { id: 'a', duration: 3, layers: [shape('a')] },
      { id: 'b', duration: 3, layers: [shape('b')] },
    ];
    expect(validateSceneDocument(fixture(scenes, 7)).ok).toBe(false);
    expect(validateSceneDocument(fixture([
      { id: 'clip', duration: 3, layers: [{
        id: 'clipped', type: 'group', x: 0.5, y: 0.5, clip: true, startTime: 0, endTime: 3, children: [],
      } as LayerSpec] },
    ])).ok).toBe(false);

    let nested: LayerSpec = shape('leaf');
    for (let i = 0; i < 5; i++) {
      nested = {
        id: `nested-${i}`,
        type: 'group',
        x: 0.5,
        y: 0.5,
        startTime: 0,
        endTime: 3,
        children: [nested],
      };
    }
    expect(validateSceneDocument(fixture([{ id: 'deep', duration: 3, layers: [nested] }])).ok).toBe(false);

    const sceneWithPlanes = (id: string, layers: LayerSpec[], transitionIn?: SceneSegment['transitionIn']): SceneSegment => ({
      id, duration: 3, layers, transitionIn,
    });
    expect(validateSceneDocument(fixture([
      sceneWithPlanes('1', planeLayers(4)),
      sceneWithPlanes('2', planeLayers(4)),
      sceneWithPlanes('3', planeLayers(4)),
    ])).ok).toBe(true);
    expect(validateSceneDocument(fixture([sceneWithPlanes('heavy', planeLayers(5))])).ok).toBe(false);
    expect(validateSceneDocument(fixture([
      sceneWithPlanes('out', planeLayers(3)),
      sceneWithPlanes('in', planeLayers(3), { type: 'fade', durationSec: 0.5 }),
    ])).ok).toBe(false);

    const cyclic = [shape('one'), shape('two')];
    cyclic[0].attachTo = 'two';
    cyclic[1].attachTo = 'one';
    expect(validateSceneDocument(fixture([{ id: 'cycle', duration: 3, layers: cyclic }])).ok).toBe(false);
  });

  it('flattens scene-local audio cues without changing synthesis formulas', () => {
    const sceneDoc = fixture([
      { id: 's1', duration: 3, layers: [shape('a')] },
      { id: 's2', duration: 3, audioCues: [{ t: 0.1, kind: 'kick' }], layers: [shape('b')] },
    ]);
    sceneDoc.audioCues = [{ t: 3.15, kind: 'chime' }];
    const flatDoc: SceneDocument = {
      ...sceneDoc,
      scenes: undefined,
      audioCues: [{ t: 3.1, kind: 'kick' }, { t: 3.15, kind: 'chime' }],
    };
    const localAudio = synthesizeAudioChunk(sceneDoc, 3 * 48_000, 10_000);
    const flatAudio = synthesizeAudioChunk(flatDoc, 3 * 48_000, 10_000);
    expect(localAudio.planarData).toEqual(flatAudio.planarData);
  });
});

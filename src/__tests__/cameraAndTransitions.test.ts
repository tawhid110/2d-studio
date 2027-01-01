import { describe, expect, it } from 'vitest';

import { evalSceneAt, formatCounterValue } from '../core/evaluate';
import type { SceneDocument } from '../core/schema';
import { DEMO_TECH_EXPLAIN } from '../demos/demoTechExplain';

describe('deterministic camera, transitions, and counters', () => {
  it('evaluates repeatable shake that decays to zero at and after its end', () => {
    const doc: SceneDocument = {
      ...DEMO_TECH_EXPLAIN,
      camera: {
        shake: { startSec: 1, durationSec: 1, amp: 12, freq: 12 },
      },
    };
    const a = evalSceneAt(doc, 1.4).camera;
    const b = evalSceneAt(doc, 1.4).camera;
    expect(a).toEqual(b);
    expect(Math.abs(a.shakeX) + Math.abs(a.shakeY)).toBeGreaterThan(0);
    expect(evalSceneAt(doc, 2).camera.shakeX).toBe(0);
    expect(evalSceneAt(doc, 2.2).camera.shakeY).toBe(0);
  });

  it('clamps transition overlap and returns the same overlap for arbitrary seek order', () => {
    const incoming: SceneDocument = {
      ...DEMO_TECH_EXPLAIN,
      transitionIn: { type: 'fade', durationSec: 8 },
    };
    const outgoing: SceneDocument = {
      ...DEMO_TECH_EXPLAIN,
      id: 'outgoing-scene',
      duration: 6,
    };
    const times = [1.5, 0.5, 1.7, 0, 3];
    const forward = times.map((time) => evalSceneAt(incoming, time, outgoing));
    const reverse = [...times].reverse().map((time) => evalSceneAt(incoming, time, outgoing)).reverse();
    expect(reverse).toEqual(forward);
    expect(forward[0].transition?.progress).toBeCloseTo(0.5);
    expect(forward[0].transition?.outgoing.time).toBeCloseTo(4.5);
    expect(forward[4].transition).toBeUndefined();
  });

  it('interpolates and formats counter values deterministically', () => {
    const counterDoc: SceneDocument = {
      ...DEMO_TECH_EXPLAIN,
      layers: [
        ...DEMO_TECH_EXPLAIN.layers,
        {
          id: 'test-counter',
          type: 'counter',
          startTime: 0,
          endTime: 10,
          from: 0,
          to: 100,
          startSec: 0,
          durationSec: 1,
          decimals: 1,
          suffix: ' Hz',
          ease: 'linear',
          color: '#ffffff',
          fontSize: 32,
        },
      ],
    };
    const counter = evalSceneAt(counterDoc, 0.5).layers.find((layer) => layer.type === 'counter');
    expect(counter?.type).toBe('counter');
    if (counter?.type === 'counter') {
      expect(counter.value).toBe(50);
      expect(counter.formatted).toBe('50.0 Hz');
    }
    expect(formatCounterValue(-12.345, { decimals: 2, prefix: '', suffix: ' ms' })).toBe('-12.35 ms');
  });
});

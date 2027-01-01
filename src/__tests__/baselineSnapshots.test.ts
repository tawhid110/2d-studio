import { describe, expect, it } from 'vitest';

import { evalSceneAt } from '../core/evaluate';
import { DEMO_KINETIC_SKIT } from '../demos/demoKineticSkit';
import { DEMO_TECH_EXPLAIN } from '../demos/demoTechExplain';

function quantize(value: unknown): unknown {
  if (typeof value === 'number') return Math.round(value * 100) / 100;
  if (Array.isArray(value)) return value.map(quantize);
  if (typeof value === 'object' && value !== null) {
    return Object.fromEntries(
      Object.entries(value).map(([key, child]) => [key, quantize(child)]),
    );
  }
  return value;
}

function legacyFrame(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(legacyFrame);
  if (typeof value === 'object' && value !== null) {
    return Object.fromEntries(
      Object.entries(value)
        .filter(([key]) => key !== 'bounds' && key !== 'sceneTime')
        .map(([key, child]) => [key, legacyFrame(child)]),
    );
  }
  return value;
}

describe('unmodified demo baseline snapshots', () => {
  it.each([
    ['demoTechExplain', DEMO_TECH_EXPLAIN],
    ['demoKineticSkit', DEMO_KINETIC_SKIT],
  ])('%s evaluates identically at representative timestamps', (name, doc) => {
    for (const time of [0.5, 4.5, 8.5]) {
      expect(quantize(legacyFrame(evalSceneAt(doc, time)))).toMatchSnapshot(`${name} @ ${time}s`);
    }
  });
});

import { describe, expect, it } from 'vitest';

import { evalSceneAt } from '../core/evaluate';
import { SCENE_SCHEMA_VERSION, validateSceneDocument } from '../core/schema';
import { createDemoKineticSkit, DEMO_KINETIC_SKIT } from '../demos/demoKineticSkit';
import { createDemoTechExplain, DEMO_TECH_EXPLAIN } from '../demos/demoTechExplain';

describe('SceneDocument schema validation', () => {
  it('renders a visible headline on the first frame of both demo scenes', () => {
    for (const doc of [DEMO_TECH_EXPLAIN, DEMO_KINETIC_SKIT]) {
      const firstFrame = evalSceneAt(doc, 0);
      const headline = firstFrame.layers.find((layer) => layer.type === 'text');

      expect(headline?.type).toBe('text');
      if (headline?.type === 'text') {
        expect(headline.localTime).toBe(0);
        expect(headline.revealStart).toBeLessThan(0);
      }
    }
  });

  it('validates Demo A (9:16 and 16:9) and enforces ZERO stick/rig layers', () => {
    const res916 = validateSceneDocument(DEMO_TECH_EXPLAIN);
    expect(res916.ok).toBe(true);
    expect(DEMO_TECH_EXPLAIN.layers.some((l) => l.type === 'rig')).toBe(false);

    const demo169 = createDemoTechExplain('16:9');
    const res169 = validateSceneDocument(demo169);
    expect(res169.ok).toBe(true);
    expect(demo169.width).toBe(1920);
    expect(demo169.height).toBe(1080);
    expect(demo169.layers.some((l) => l.type === 'rig')).toBe(false);
  });

  it('validates Demo B (9:16 and 16:9) with procedural rig and splitCompare layers', () => {
    const res916 = validateSceneDocument(DEMO_KINETIC_SKIT);
    expect(res916.ok).toBe(true);
    expect(DEMO_KINETIC_SKIT.layers.some((l) => l.type === 'rig')).toBe(true);
    expect(DEMO_KINETIC_SKIT.layers.some((l) => l.type === 'splitCompare')).toBe(true);

    const res169 = validateSceneDocument(createDemoKineticSkit('16:9'));
    expect(res169.ok).toBe(true);
  });

  it('rejects wrong schemaVersion, non-positive duration, and duplicate layer ids', () => {
    const badDoc = {
      ...DEMO_TECH_EXPLAIN,
      schemaVersion: SCENE_SCHEMA_VERSION + 1,
      duration: -2,
      layers: [DEMO_TECH_EXPLAIN.layers[0], DEMO_TECH_EXPLAIN.layers[0]],
    };
    const res = validateSceneDocument(badDoc);
    expect(res.ok).toBe(false);
    if (!res.ok) {
      const paths = res.errors.map((e) => e.path);
      expect(paths).toContain('schemaVersion');
      expect(paths).toContain('duration');
      expect(paths.some((p) => p.includes('layers[1].id'))).toBe(true);
    }
  });

  it('rejects unsupported font families and non-monotonic keyframes', () => {
    const badDoc = {
      ...DEMO_TECH_EXPLAIN,
      layers: [
        {
          id: 'bad-text',
          type: 'text',
          startTime: 0,
          endTime: 5,
          text: 'Hello',
          fontFamily: 'Comic Sans MS',
          fontSize: 32,
          color: '#FFFFFF',
          maxWidth: 400,
          transform: {
            x: [
              { t: 2, value: 100 },
              { t: 1, value: 200 },
            ],
          },
        },
      ],
    };

    const res = validateSceneDocument(badDoc);
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.errors.some((e) => e.path.includes('fontFamily'))).toBe(true);
      expect(res.errors.some((e) => e.message.includes('non-decreasing'))).toBe(true);
    }
  });
});

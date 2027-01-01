import { describe, expect, it } from 'vitest';

import { evalSceneAt } from '../core/evaluate';
import { hash01, springAt } from '../core/math';
import { projectConvexSolid, projectTiltedPlane } from '../core/projector25d';
import { solveStickRig } from '../core/rig';
import { DEMO_KINETIC_SKIT } from '../demos/demoKineticSkit';
import { DEMO_TECH_EXPLAIN } from '../demos/demoTechExplain';
import { synthesizeAudioChunk } from '../export/synthAudio';

describe('Deterministic math, evaluation, 2.5D projection, rig, and audio', () => {
  it('evaluates closed-form springAt across underdamped, critically damped, and overdamped regimes', () => {
    expect(springAt(0, { stiffness: 180, damping: 14 })).toBe(0);
    expect(springAt(-0.5, { stiffness: 180, damping: 14 })).toBe(0);

    // Underdamped overshoots 1.0 then settles to 1.0
    const underPeak = springAt(0.26, { stiffness: 180, damping: 10, mass: 1 });
    expect(underPeak).toBeGreaterThan(1.0);
    expect(springAt(4.0, { stiffness: 180, damping: 10, mass: 1 })).toBeCloseTo(1, 5);

    // Critically damped (c = 2*sqrt(k*m)) approaches 1 monotonically
    const critMid = springAt(0.2, { stiffness: 100, damping: 20, mass: 1 });
    expect(critMid).toBeGreaterThan(0.5);
    expect(critMid).toBeLessThanOrEqual(1.0);

    // Overdamped stays strictly below 1 and settles cleanly
    const overMid = springAt(0.3, { stiffness: 100, damping: 35, mass: 1 });
    expect(overMid).toBeGreaterThan(0);
    expect(overMid).toBeLessThan(1);
    expect(springAt(5.0, { stiffness: 100, damping: 35, mass: 1 })).toBeCloseTo(1, 4);
  });

  it('produces identical stateless hash01 values regardless of call order', () => {
    const a1 = hash01(42, 100);
    const b1 = hash01(42, 200);
    const b2 = hash01(42, 200);
    const a2 = hash01(42, 100);
    expect(a1).toBe(a2);
    expect(b1).toBe(b2);
    expect(a1).not.toBe(b1);
    expect(a1).toBeGreaterThanOrEqual(0);
    expect(a1).toBeLessThan(1);
  });

  it('evalSceneAt produces bit-identical EvaluatedFrame across random seek order', () => {
    const timestamps = [0, 1.3333, 3.7, 6.5, 9.9667];
    for (const doc of [DEMO_TECH_EXPLAIN, DEMO_KINETIC_SKIT]) {
      const forward = timestamps.map((t) => evalSceneAt(doc, t));
      const reverse = [...timestamps].reverse().map((t) => evalSceneAt(doc, t)).reverse();
      expect(reverse).toEqual(forward);
    }
  });

  it('2.5D convex solid culls backfaces and sorts visible faces back-to-front', () => {
    const cube = projectConvexSolid({
      solid: 'box',
      size: 200,
      rotX: 0.4,
      rotY: 0.6,
    });
    // A cube viewed obliquely shows 1 to 3 front-facing faces out of 6
    expect(cube.faces.length).toBeGreaterThanOrEqual(1);
    expect(cube.faces.length).toBeLessThanOrEqual(3);
    for (let i = 1; i < cube.faces.length; i++) {
      expect(cube.faces[i].avgZ).toBeGreaterThanOrEqual(cube.faces[i - 1].avgZ);
    }

    const plane = projectTiltedPlane({
      width: 600,
      height: 300,
      tiltX: 0.3,
      tiltY: -0.2,
    });
    expect(plane.frontFacing).toBe(true);
    expect(plane.corners).toHaveLength(4);
  });

  it('procedural stick rig solves deterministic anchors and synthAudio is bit-exact', () => {
    const rigA = solveStickRig(
      {
        torsoLean: 0.1,
        headTilt: -0.05,
        shoulderL: 0.4,
        elbowL: -0.5,
        shoulderR: -1.8,
        elbowR: -0.3,
        hipL: 0.2,
        kneeL: 0.1,
        hipR: -0.2,
        kneeR: -0.1,
        squashY: 1,
      },
      1.5,
    );
    expect(rigA.anchors.handR.x).toBe(rigA.handR.x);
    expect(rigA.anchors.handR.y).toBe(rigA.handR.y);

    const chunk1 = synthesizeAudioChunk(DEMO_TECH_EXPLAIN, 4800, 1024);
    const chunk2 = synthesizeAudioChunk(DEMO_TECH_EXPLAIN, 4800, 1024);
    expect(chunk1.planarData).toEqual(chunk2.planarData);
    expect(chunk1.planarData.length).toBe(2048);
  });

  it('synthesizes impact, pop, whoosh, and tick cues bit-exactly', () => {
    const doc = {
      ...DEMO_TECH_EXPLAIN,
      audioCues: [
        { t: 0, kind: 'impact' as const },
        { t: 0.1, kind: 'pop' as const },
        { t: 0.2, kind: 'whoosh' as const },
        { t: 0.3, kind: 'tick' as const },
      ],
    };
    const first = synthesizeAudioChunk(doc, 0, 24_000);
    const second = synthesizeAudioChunk(doc, 0, 24_000);
    expect(first.planarData).toEqual(second.planarData);
    expect(first.planarData.every(Number.isFinite)).toBe(true);
  });
});

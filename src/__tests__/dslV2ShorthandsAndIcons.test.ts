import { describe, expect, it } from 'vitest';

import { evalSceneAt } from '../core/evaluate';
import { DSL_ICONS, getIconVectorPath } from '../core/icons';
import { validateSceneDocument } from '../core/schema';
import { parseDsl } from '../dsl/parser';

describe('DSL v2 motion shorthands and built-in vector ICONs', () => {
  it('compiles enter=pop and exit=fade shorthands into smooth opacity and scale keyframes', () => {
    const parsed = parseDsl(`
VIDEO 1080x1920 "Motion Shorthands" fps=30 duration=3
TEXT "Hello v2" x=0.5 y=0.5 fontSize=0.06 enter=pop exit=fade enterDur=0.4 exitDur=0.3
`);
    expect(parsed.errors).toEqual([]);
    expect(parsed.ok).toBe(true);
    const doc = parsed.doc!;
    expect(validateSceneDocument(doc).ok).toBe(true);

    // At t=0: opacity starts at 0 and scale starts popped down (0.55)
    const atStart = evalSceneAt(doc, 0).layers[0];
    expect(atStart).toBeUndefined(); // opacity <= 0.001 culled at frame 0

    // At t=0.2: mid-entrance
    const midEnter = evalSceneAt(doc, 0.2).layers[0];
    expect(midEnter.transform.opacity).toBeGreaterThan(0.1);
    expect(midEnter.transform.opacity).toBeLessThan(1);
    expect(midEnter.transform.scaleX).toBeGreaterThan(0.55);

    // At t=1.5: fully settled
    const settled = evalSceneAt(doc, 1.5).layers[0];
    expect(settled.transform.opacity).toBeCloseTo(1, 3);
    expect(settled.transform.scaleX).toBeCloseTo(1, 3);

    // At t=2.85: halfway through 0.3s fade exit
    const fading = evalSceneAt(doc, 2.85).layers[0];
    expect(fading.transform.opacity).toBeGreaterThan(0.1);
    expect(fading.transform.opacity).toBeLessThan(0.95);
  });

  it('compiles enter=slide_up inside a GROUP without breaking container centering', () => {
    const parsed = parseDsl(`
VIDEO 1920x1080 "Group Slide" fps=30 duration=3
GROUP x=0.5 y=0.5 w=0.6 h=0.5
  TEXT "Centered" x=0.5 y=0.5 enter=slide_up enterDur=0.4
END_GROUP
`);
    expect(parsed.errors).toEqual([]);
    const doc = parsed.doc!;

    const mid = evalSceneAt(doc, 1.5);
    const group = mid.layers[0];
    expect(group.type).toBe('group');
    if (group.type === 'group') {
      expect(group.children[0].transform.x).toBeCloseTo(0, 3);
      expect(group.children[0].transform.y).toBeCloseTo(0, 3);
    }
  });

  it('parses and evaluates all built-in ICON directives cleanly', () => {
    for (const icon of DSL_ICONS) {
      const pathSpec = getIconVectorPath(icon);
      expect(pathSpec.points.length).toBeGreaterThanOrEqual(3);
    }

    const parsed = parseDsl(`
VIDEO 1080x1920 "Icon Showcase" fps=30 duration=2
ICON rocket x=0.5 y=0.4 size=0.18 color="#F59E0B" enter=pop
ICON bolt x=0.3 y=0.6 size=0.12 color="#38BDF8" stroke="#FFFFFF" lineWidth=4
ICON check x=0.7 y=0.6 size=0.12 color="#22C55E"
`);
    expect(parsed.errors).toEqual([]);
    expect(parsed.ok).toBe(true);
    const doc = parsed.doc!;
    expect(validateSceneDocument(doc).ok).toBe(true);

    const frame = evalSceneAt(doc, 1.0);
    expect(frame.layers).toHaveLength(3);
    expect(frame.layers[0].type).toBe('shape');
  });
});

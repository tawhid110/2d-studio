import { describe, expect, it, vi } from 'vitest';

import { evalSceneAt } from '../core/evaluate';
import { EXPORT_RENDER_PROFILE } from '../core/governor';
import { drawDebugOverlay, drawEvaluatedFrame } from '../core/render';
import type { SceneDocument } from '../core/schema';
import { parseDsl } from '../dsl/parser';

interface Mat2D {
  a: number;
  b: number;
  c: number;
  d: number;
  e: number;
  f: number;
}

const IDENTITY: Mat2D = { a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 };

function mulMat(m1: Mat2D, m2: Mat2D): Mat2D {
  return {
    a: m1.a * m2.a + m1.c * m2.b,
    b: m1.b * m2.a + m1.d * m2.b,
    c: m1.a * m2.c + m1.c * m2.d,
    d: m1.b * m2.c + m1.d * m2.d,
    e: m1.a * m2.e + m1.c * m2.f + m1.e,
    f: m1.b * m2.e + m1.d * m2.f + m1.f,
  };
}

function applyMat(m: Mat2D, x: number, y: number): { x: number; y: number } {
  return {
    x: m.a * x + m.c * y + m.e,
    y: m.b * x + m.d * y + m.f,
  };
}

function createTrackingCanvasContext(width: number, height: number) {
  let current: Mat2D = { ...IDENTITY };
  const stack: Mat2D[] = [];
  let saveCount = 0;
  let restoreCount = 0;
  let minDepth = 0;

  const arcCalls: Array<{ x: number; y: number; radius: number }> = [];
  const lineSegments: Array<{ x1: number; y1: number; x2: number; y2: number }> = [];
  let lastMove: { x: number; y: number } | null = null;

  const target: Record<string, unknown> = {
    canvas: { width, height },
    globalAlpha: 1,
    direction: 'ltr',
    save: () => {
      saveCount += 1;
      stack.push({ ...current });
    },
    restore: () => {
      restoreCount += 1;
      const popped = stack.pop();
      if (!popped) {
        minDepth = Math.min(minDepth, saveCount - restoreCount);
        current = { ...IDENTITY };
      } else {
        current = popped;
      }
    },
    translate: (x: number, y: number) => {
      current = mulMat(current, { a: 1, b: 0, c: 0, d: 1, e: x, f: y });
    },
    rotate: (angle: number) => {
      const cos = Math.cos(angle);
      const sin = Math.sin(angle);
      current = mulMat(current, { a: cos, b: sin, c: -sin, d: cos, e: 0, f: 0 });
    },
    scale: (sx: number, sy: number) => {
      current = mulMat(current, { a: sx, b: 0, c: 0, d: sy, e: 0, f: 0 });
    },
    setTransform: (a: number, b: number, c: number, d: number, e: number, f: number) => {
      current = { a, b, c, d, e, f };
    },
    resetTransform: () => {
      current = { ...IDENTITY };
    },
    arc: (x: number, y: number, radius: number) => {
      const p = applyMat(current, x, y);
      arcCalls.push({ x: p.x, y: p.y, radius });
    },
    moveTo: (x: number, y: number) => {
      lastMove = applyMat(current, x, y);
    },
    lineTo: (x: number, y: number) => {
      const p = applyMat(current, x, y);
      if (lastMove) {
        lineSegments.push({ x1: lastMove.x, y1: lastMove.y, x2: p.x, y2: p.y });
      }
      lastMove = p;
    },
    measureText: (text: string) => ({ width: [...text].length * 10 }),
    createLinearGradient: () => ({ addColorStop: vi.fn() }),
    createRadialGradient: () => ({ addColorStop: vi.fn() }),
    setLineDash: vi.fn(),
  };

  const ctx = new Proxy(target, {
    get(obj, key) {
      if (key in obj) return obj[key as string];
      return vi.fn();
    },
    set(obj, key, value) {
      obj[key as string] = value;
      return true;
    },
  });

  return {
    ctx: ctx as unknown as CanvasRenderingContext2D,
    arcCalls,
    lineSegments,
    getState: () => ({
      saveCount,
      restoreCount,
      depth: stack.length,
      minDepth,
      matrix: { ...current },
    }),
  };
}

function compileDslOrThrow(dsl: string): SceneDocument {
  const parsed = parseDsl(dsl);
  expect(parsed.errors).toEqual([]);
  expect(parsed.doc).toBeTruthy();
  return parsed.doc!;
}

describe('GROUP coordinate origin, nested transforms, and Canvas 2D state parity', () => {
  it('centers a child at (0.5, 0.5) inside GROUP x=0.5 y=0.5 w=1 h=1 at exact stage center (960, 540)', () => {
    const doc = compileDslOrThrow(`
VIDEO 1920x1080 "Group Center" fps=30 duration=2
GROUP x=0.5 y=0.5 w=1 h=1
  SHAPE circle x=0.5 y=0.5 r=0.1 fill="#38BDF8"
END_GROUP
`);
    const frame = evalSceneAt(doc, 0.5);
    const group = frame.layers[0];
    expect(group.type).toBe('group');
    if (group.type !== 'group') return;

    expect(group.transform.x).toBeCloseTo(960, 5);
    expect(group.transform.y).toBeCloseTo(540, 5);
    const circle = group.children[0];
    expect(circle.transform.x).toBeCloseTo(0, 5);
    expect(circle.transform.y).toBeCloseTo(0, 5);
    expect((circle.bounds!.x + circle.bounds!.width / 2) * 1920).toBeCloseTo(960, 3);
    expect((circle.bounds!.y + circle.bounds!.height / 2) * 1080).toBeCloseTo(540, 3);

    const probe = createTrackingCanvasContext(1920, 1080);
    drawEvaluatedFrame(probe.ctx, frame, {}, EXPORT_RENDER_PROFILE);
    expect(probe.arcCalls).toHaveLength(1);
    expect(probe.arcCalls[0].x).toBeCloseTo(960, 3);
    expect(probe.arcCalls[0].y).toBeCloseTo(540, 3);
  });

  it('pivots GROUP x=0.5 y=0.5 w=0.5 h=0.5 rotation=45 scale=1.5 cleanly around (960, 540) without drift', () => {
    const doc = compileDslOrThrow(`
VIDEO 1920x1080 "Group Pivot" fps=30 duration=2
GROUP x=0.5 y=0.5 w=0.5 h=0.5 rotation=45 scale=1.5
  SHAPE circle x=0.5 y=0.5 r=0.1 fill="#F97316"
END_GROUP
`);
    const frame = evalSceneAt(doc, 0.5);
    const group = frame.layers[0];
    expect(group.type).toBe('group');
    if (group.type !== 'group') return;

    const circle = group.children[0];
    expect(circle.transform.x).toBeCloseTo(0, 5);
    expect(circle.transform.y).toBeCloseTo(0, 5);
    expect((circle.bounds!.x + circle.bounds!.width / 2) * 1920).toBeCloseTo(960, 3);
    expect((circle.bounds!.y + circle.bounds!.height / 2) * 1080).toBeCloseTo(540, 3);

    const probe = createTrackingCanvasContext(1920, 1080);
    drawEvaluatedFrame(probe.ctx, frame, {}, EXPORT_RENDER_PROFILE);
    expect(probe.arcCalls).toHaveLength(1);
    expect(probe.arcCalls[0].x).toBeCloseTo(960, 3);
    expect(probe.arcCalls[0].y).toBeCloseTo(540, 3);
  });

  it('keeps (0.5, 0.5) centered across nested GROUP depths 2, 3, and 4 with rotation and scale', () => {
    for (const depth of [2, 3, 4]) {
      const lines = ['VIDEO 1920x1080 "Nested Group" fps=30 duration=2'];
      for (let d = 0; d < depth; d++) {
        lines.push(`${'  '.repeat(d)}GROUP x=0.5 y=0.5 w=0.8 h=0.8 rotation=${15 * (d + 1)} scale=${d % 2 === 0 ? 1.1 : 0.9}`);
      }
      lines.push(`${'  '.repeat(depth)}SHAPE circle x=0.5 y=0.5 r=0.1 fill="#22C55E"`);
      for (let d = depth - 1; d >= 0; d--) {
        lines.push(`${'  '.repeat(d)}END_GROUP`);
      }

      const doc = compileDslOrThrow(lines.join('\n'));
      const frame = evalSceneAt(doc, 0.5);

      let cursor = frame.layers[0];
      for (let d = 0; d < depth; d++) {
        expect(cursor.type).toBe('group');
        if (cursor.type === 'group') {
          cursor = cursor.children[0];
        }
      }
      expect((cursor.bounds!.x + cursor.bounds!.width / 2) * 1920).toBeCloseTo(960, 2);
      expect((cursor.bounds!.y + cursor.bounds!.height / 2) * 1080).toBeCloseTo(540, 2);

      const probe = createTrackingCanvasContext(1920, 1080);
      drawEvaluatedFrame(probe.ctx, frame, {}, EXPORT_RENDER_PROFILE);
      expect(probe.arcCalls).toHaveLength(1);
      expect(probe.arcCalls[0].x).toBeCloseTo(960, 2);
      expect(probe.arcCalls[0].y).toBeCloseTo(540, 2);
    }
  });

  it('positions off-center child coordinates relative to nested GROUP dimensions', () => {
    const doc = compileDslOrThrow(`
VIDEO 1920x1080 "Nested Offset" fps=30 duration=2
GROUP x=0.5 y=0.5 w=0.5 h=0.5
  GROUP x=0.5 y=0.5 w=0.5 h=0.5
    SHAPE circle x=0.25 y=0.75 r=0.1 fill="#A855F7"
  END_GROUP
END_GROUP
`);
    // Outer box: 960x540 centered at (960, 540).
    // Inner box: 480x270 centered at (960, 540).
    // Child at (0.25, 0.75) inside inner box:
    //   dx = (0.25 - 0.5) * 480 = -120 -> world X = 840
    //   dy = (0.75 - 0.5) * 270 = +67.5 -> world Y = 607.5
    const frame = evalSceneAt(doc, 0.5);
    const probe = createTrackingCanvasContext(1920, 1080);
    drawEvaluatedFrame(probe.ctx, frame, {}, EXPORT_RENDER_PROFILE);

    expect(probe.arcCalls).toHaveLength(1);
    expect(probe.arcCalls[0].x).toBeCloseTo(840, 3);
    expect(probe.arcCalls[0].y).toBeCloseTo(607.5, 3);
  });

  it('evaluates and renders SHAPE line accurately inside a rotated GROUP', () => {
    const doc = compileDslOrThrow(`
VIDEO 1920x1080 "Rotated Line" fps=30 duration=2
GROUP x=0.5 y=0.5 w=0.5 h=0.5 rotation=90
  SHAPE line x=0.5 y=0.5 x2=0.25 y2=0 stroke="#FACC15" lineWidth=6
END_GROUP
`);
    // Group box is 960x540 centered at (960, 540) rotated +90 deg clockwise.
    // Line starts at group center (0, 0) and extends local (+0.25 * 960 = +240, 0).
    // After +90 deg rotation around (960, 540), endpoints are (960, 540) -> (960, 780).
    const frame = evalSceneAt(doc, 0.5);
    const group = frame.layers[0];
    expect(group.type).toBe('group');
    if (group.type !== 'group') return;

    const line = group.children[0];
    expect(line.type).toBe('shape');
    if (line.type !== 'shape') return;

    expect(line.transform.x).toBeCloseTo(0, 5);
    expect(line.transform.y).toBeCloseTo(0, 5);
    expect(line.x2).toBeCloseTo(240, 3);
    expect(line.y2).toBeCloseTo(0, 5);
    // Bounds should cover vertical span [540..780] centered horizontally on 960
    expect((line.bounds!.x + line.bounds!.width / 2) * 1920).toBeCloseTo(960, 2);
    expect(line.bounds!.y * 1080).toBeLessThanOrEqual(540);
    expect((line.bounds!.y + line.bounds!.height) * 1080).toBeGreaterThanOrEqual(780);

    const probe = createTrackingCanvasContext(1920, 1080);
    drawEvaluatedFrame(probe.ctx, frame, {}, EXPORT_RENDER_PROFILE);
    expect(probe.lineSegments.length).toBeGreaterThanOrEqual(1);
    const seg = probe.lineSegments[0];
    expect(seg.x1).toBeCloseTo(960, 3);
    expect(seg.y1).toBeCloseTo(540, 3);
    expect(seg.x2).toBeCloseTo(960, 3);
    expect(seg.y2).toBeCloseTo(780, 3);
  });

  it('maintains exact ctx.save() / ctx.restore() parity across multi-scene transitions, containers, and all layer types', () => {
    const doc = compileDslOrThrow(`
VIDEO 1920x1080 "Parity Multi-Scene" fps=30 theme=dark_slate

SCENE "scene-1" duration=2.5 backdrop=gradient_mesh colors="#0F172A,#1E293B" parallax=0.3 header="SCENE ONE" caption="Testing save/restore parity"
  CAMERA x=0.5->0.52 y=0.5 zoom=1.0->1.08 rotation=0->5 tiltDeg=6 shake="0.1,0.5,0.01,18"
  GROUP x=0.5 y=0.5 w=0.8 h=0.7 rotation=12 scale=1.05 clipRadius=0.04
    SHAPE rect x=0.25 y=0.3 w=0.2 h=0.18 fill="#38BDF8" stroke="#E0F2FE"
    SHAPE line x=0.5 y=0.5 x2=0.2 y2=-0.1 stroke="#F97316" lineWidth=4
    TEXT "Nested Headline" x=0.5 y=0.2 fontSize=0.04 color="#F8FAFC" backdrop="rgba(15,23,42,0.7)"
    COUNTER x=0.75 y=0.3 from=0 to=100 suffix="%" color="#22C55E"
    CALLOUT "Node A" targetX=0.25 targetY=0.3 labelX=0.75 labelY=0.7 color="#FACC15"
    FX pulse_rings x=0.5 y=0.5 r=0.18 color="#38BDF8" startSec=0 duration=2 count=4
    GROUP x=0.5 y=0.75 w=0.6 h=0.3 clip=true
      STACK row x=0.5 y=0.5 w=0.9 h=0.8 gap=0.03 align=center justify=center
        SHAPE circle r=0.06 fill="#A855F7"
        SPEECH_BUBBLE "Hello parity!" w=0.4 h=0.45
      END_STACK
    END_GROUP
  END_GROUP

SCENE "scene-2" duration=2.5 backdrop=paper_grid colors="#090D16,#38BDF8" transition=wipe_left transitionDuration=0.5 header="SCENE TWO" caption="All primitives"
  CAMERA zoom=1.05 rotation=-3
  MOCKUP browser x=0.3 y=0.5 w=0.35 h=0.35 title="Demo"
  CODE_BLOCK ts x=0.7 y=0.35 w=0.35 h=0.28
\`\`\`
const center = 0.5;
\`\`\`
  GAUGE ring x=0.7 y=0.72 w=0.22 h=0.22 value=78 max=100 label="CPU"
  SPLIT_COMPARE x=0.3 y=0.78 w=0.35 h=0.18 beforeLabel="Old" afterLabel="New" beforeValue=40 afterValue=95
  PLANE25D x=0.15 y=0.25 w=0.16 h=0.14 tiltX=25 tiltY=-15
  SOLID25D box x=0.88 y=0.25 size=0.12
  RIG wave x=0.15 y=0.75 scale=0.8
  IMAGE asset="missing-asset" x=0.5 y=0.5 w=0.15 h=0.15

SCENE "scene-3" duration=2.0 backdrop=radialGradient colors="#1E1B4B,#4338CA" transition=zoom_punch transitionDuration=0.4
  IMAGE asset="loaded-asset" x=0.5 y=0.5 w=0.2 h=0.2
`);

    // Add a signalPulse shape directly into scene-1 to exercise drawPulses early-return and active branches
    const scene1 = doc.scenes![0];
    scene1.layers.push({
      id: 'pulse-line',
      type: 'shape',
      shape: 'line',
      startTime: 0,
      endTime: 2.5,
      transform: { x: 200, y: 200 },
      x2: 300,
      y2: 0,
      stroke: '#38BDF8',
      lineWidth: 3,
      signalPulses: { count: 3, speed: 1.2, color: '#FACC15', radius: 6 },
    });

    // Mock bitmap for the loaded-asset image layer
    const mockBitmap = { width: 320, height: 180 } as unknown as ImageBitmap;
    const assets = {
      images: new Map<string, ImageBitmap>([['loaded-asset', mockBitmap]]),
    };

    const sampleTimes = [0.2, 1.2, 2.7, 3.8, 5.15, 6.2];
    for (const t of sampleTimes) {
      const frame = evalSceneAt(doc, t);
      const probe = createTrackingCanvasContext(1920, 1080);

      drawEvaluatedFrame(probe.ctx, frame, assets, EXPORT_RENDER_PROFILE);
      const afterFrame = probe.getState();
      expect(afterFrame.saveCount).toBeGreaterThan(0);
      expect(afterFrame.saveCount).toBe(afterFrame.restoreCount);
      expect(afterFrame.depth).toBe(0);
      expect(afterFrame.minDepth).toBe(0);
      expect(afterFrame.matrix).toEqual(IDENTITY);

      drawDebugOverlay(probe.ctx, frame);
      const afterDebug = probe.getState();
      expect(afterDebug.saveCount).toBe(afterDebug.restoreCount);
      expect(afterDebug.depth).toBe(0);
      expect(afterDebug.minDepth).toBe(0);
      expect(afterDebug.matrix).toEqual(IDENTITY);
    }
  });
});

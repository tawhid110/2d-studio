import { describe, expect, it } from 'vitest';

import { evalSceneAt, getDocumentDuration } from '../core/evaluate';
import { checkSceneLayout } from '../core/layoutChecker';
import { SCENE_SCHEMA_VERSION, validateSceneDocument } from '../core/schema';
import { DEMO_KINETIC_SKIT } from '../demos/demoKineticSkit';
import { DEMO_TECH_EXPLAIN } from '../demos/demoTechExplain';
import { buildAiFixReport, decompileToDsl, parseDsl } from '../dsl';

describe('Forgiving Pseudocode DSL (parseDsl, decompileToDsl, buildAiFixReport)', () => {
  it('strips outer markdown fences, comments, trailing commas, and accepts = or : syntax', () => {
    const wrapped = [
      '```dsl',
      '# Top-level comment',
      'video 1080x1920 "Forgiving Syntax Test", fps: 30, theme: dark_slate,',
      '// Inline and full-line comments must not break hex colors or URLs',
      'scene "intro", duration: 3.0, backdrop: dot_matrix, colors: "#0B1220,#38BDF8", header: "HELLO", caption: "Footer text",',
      '  sfx 0.25 glitch, volume: 0.4, pitch: 440,',
      '  mockup browser x: 0.5, y: 0.42, w: 0.78, h: 0.24, title: "Demo", url: "https://2d-forge.local/app", // inline note',
      '  shape rect x=0.5 y=0.72 w=0.5 h=0.1 fill="#38BDF8" shadow="0.02,0.005,0.005,rgba(0,0,0,0.4)" strokeDash="0.02,0.01" fillGradient="linear:45:#38BDF8,#6366F1"',
      '```',
    ].join('\n');

    const res = parseDsl(wrapped);
    expect(res.errors).toEqual([]);
    expect(res.schemaErrors).toEqual([]);
    expect(res.ok).toBe(true);
    expect(res.doc?.schemaVersion).toBe(SCENE_SCHEMA_VERSION);
    expect(res.doc?.scenes?.length).toBe(1);
    expect(res.doc?.scenes?.[0].audioCues?.[0]).toMatchObject({ t: 0.25, kind: 'glitch' });
    const mockup = res.doc?.scenes?.[0].layers[0];
    expect(mockup?.type).toBe('mockup');
    if (mockup?.type === 'mockup') {
      expect(mockup.url).toBe('https://2d-forge.local/app');
    }
  });

  it('parses multiline fenced CODE_BLOCK, GROUP/STACK containers, CAMERA, and all 12 SFX cues', () => {
    const script = [
      'VIDEO 1080x1920 "Full Feature DSL" fps=30 theme=terminal_dark',
      'SCENE "code-and-stack" duration=3.5 theme=terminal_dark backdrop=dot_matrix transition=fade transitionDuration=0.4',
      '  CAMERA zoom=1.05->1.0@0..0.5 shake="0.1,0.3,0.01,18"',
      '  SFX t=0.0 kind=kick',
      '  SFX t=0.2 kind=pulse',
      '  SFX t=0.4 kind=chime',
      '  SFX t=0.6 kind=whoosh',
      '  SFX t=0.8 kind=accent',
      '  SFX t=1.0 kind=impact',
      '  SFX t=1.2 kind=pop',
      '  SFX t=1.4 kind=tick',
      '  SFX t=1.6 kind=riser',
      '  SFX t=1.8 kind=bass_drop',
      '  SFX t=2.0 kind=glitch',
      '  SFX t=2.2 kind=ding',
      '  CODE_BLOCK lang=ts x=0.5 y=0.32 w=0.82 h=0.24 highlight="1,2" lineNumbers=true',
      '  ```ts',
      '  const fps = 30;',
      '  const frame = evalSceneAt(doc, 1.0);',
      '  ```',
      '  GROUP x=0.5 y=0.62 w=0.8 h=0.24 clip=true',
      '    STACK row x=0 y=0 w=0.76 h=0.18 gap=0.03 align=center justify=center',
      '      TEXT "LEFT" font="Space Grotesk" fontSize=0.04 color="#6EE7A8"',
      '      TEXT "RIGHT" font="Inter" fontSize=0.04 color="#C8F7D8"',
      '    END_STACK',
      '  END_GROUP',
    ].join('\n');

    const res = parseDsl(script);
    expect(res.errors).toEqual([]);
    expect(res.schemaErrors).toEqual([]);
    expect(res.ok).toBe(true);
    expect(res.doc?.scenes?.[0].audioCues?.length).toBe(12);
    const codeLayer = res.doc?.scenes?.[0].layers.find((l) => l.type === 'code_block');
    expect(codeLayer?.type).toBe('code_block');
    if (codeLayer?.type === 'code_block') {
      expect(codeLayer.code).toContain('const fps = 30;');
      expect(codeLayer.code).toContain('evalSceneAt(doc, 1.0)');
    }
    const groupLayer = res.doc?.scenes?.[0].layers.find((l) => l.type === 'group');
    expect(groupLayer?.type).toBe('group');
    if (groupLayer?.type === 'group') {
      expect(groupLayer.children[0]?.type).toBe('stack');
    }
    expect(evalSceneAt(res.doc!, 1.2).layers.length).toBeGreaterThan(0);
  });

  it('collects multiple line-numbered errors with normalized 0..1 hints in one pass', () => {
    const broken = [
      'VIDEO 1080x1920 "Broken Script" theme=neon_vapor',
      'SCENE "bad" duration=3 backdrop=lava_lamp',
      '  SFX t=-1 kind=laser_beam',
      '  TEXT "Oops" x=540 y=960 w=800',
      '  BOGUS_DIRECTIVE foo=bar',
      '  GROUP x=0.5 y=0.5',
      '    SHAPE rect x=0 y=0 w=0.2 h=0.2',
    ].join('\n');

    const res = parseDsl(broken);
    expect(res.ok).toBe(false);
    expect(res.errors.length).toBeGreaterThanOrEqual(6);

    const byCode = new Set(res.errors.map((e) => e.code));
    expect(byCode.has('DSL_INVALID_ENUM')).toBe(true);
    expect(byCode.has('DSL_OUT_OF_RANGE')).toBe(true);
    expect(byCode.has('DSL_UNKNOWN_DIRECTIVE')).toBe(true);
    expect(byCode.has('DSL_UNCLOSED_BLOCK')).toBe(true);

    const rangeErr = res.errors.find((e) => e.code === 'DSL_OUT_OF_RANGE');
    expect(rangeErr?.line).toBe(4);
    expect(rangeErr?.hint).toContain('0..1');

    const report = buildAiFixReport({
      mode: 'dsl',
      source: broken,
      dslErrors: res.errors,
      schemaErrors: res.schemaErrors,
      layoutDiagnostics: res.doc ? checkSceneLayout(res.doc) : [],
    });
    expect(report).toContain('DSL Parse Errors');
    expect(report).toContain('Line 4');
    expect(report).toContain('0..1');
  });

  it('round-trips multi-scene and single-scene documents through decompileToDsl -> parseDsl', () => {
    const multiSource = [
      'VIDEO 1080x1920 "Roundtrip Reel" fps=30 theme=paper_editorial seed=777',
      'SCENE "one" duration=2.5 theme=paper_editorial backdrop=paper_grid header="ONE" caption="First"',
      '  SFX t=0.2 kind=ding volume=0.4',
      '  GAUGE arc x=0.5 y=0.5 w=0.5 h=0.2 value=20->90 label="Score" unit="%"',
      'SCENE "two" duration=2.5 theme=manga_ink backdrop=speed_lines transition=fade transitionDuration=0.3 header="TWO" caption="Second"',
      '  SFX t=0.1 kind=pop volume=0.5',
      '  SPEECH_BUBBLE "Round trip works!" x=0.5 y=0.4 w=0.74 h=0.14 style=manga tail=bottom-left',
      '  RIG wave x=0.5 y=0.68 scale=1.0 color="#111111" accent="#E11D48"',
    ].join('\n');

    const first = parseDsl(multiSource);
    expect(first.ok).toBe(true);
    const decompiled = decompileToDsl(first.doc!);
    const second = parseDsl(decompiled);
    expect(second.errors).toEqual([]);
    expect(second.schemaErrors).toEqual([]);
    expect(second.ok).toBe(true);
    expect(second.doc?.scenes?.length).toBe(2);
    expect(getDocumentDuration(second.doc!)).toBeCloseTo(5.0, 2);

    // Also verify Demo A and Demo B decompile & re-parse cleanly
    for (const demo of [DEMO_TECH_EXPLAIN, DEMO_KINETIC_SKIT]) {
      const demoDsl = decompileToDsl(demo);
      const reparsed = parseDsl(demoDsl);
      expect(reparsed.errors).toEqual([]);
      expect(reparsed.schemaErrors).toEqual([]);
      expect(reparsed.ok).toBe(true);
      expect(validateSceneDocument(reparsed.doc).ok).toBe(true);
    }
  });

  it('supports animated x/y (keyframes, spring, ease) at top-level and inside containers', () => {
    const script = [
      'VIDEO 1080x1920 "Animated Coords" fps=30',
      'SCENE "motion" duration=3.0',
      '  SHAPE circle id="mover" x=0.2->0.8@0..2:easeOutQuad y=spring(0.3->0.6@0.2,200,18) r=0.06 fill="#38BDF8"',
      '  TEXT "Tri" id="multi" x=keyframes(0:0.2:easeOutQuad,1.5:0.8:easeInOutCubic,3:0.5) y=ease(0.25->0.45@0..1.5,easeOutQuart)',
      '  GROUP id="grp" x=0.5 y=0.7 w=0.6 h=0.2',
      '    SHAPE rect id="inner" x=-0.2->0.2@0..2 y=0 w=0.15 h=0.08 fill="#22C55E"',
      '  END_GROUP',
    ].join('\n');

    const res = parseDsl(script);
    expect(res.errors).toEqual([]);
    expect(res.schemaErrors).toEqual([]);
    expect(res.ok).toBe(true);

    const layers = res.doc!.scenes![0].layers;
    const mover = layers.find((l) => l.id === 'mover');
    expect(mover?.type).toBe('shape');
    if (mover?.type === 'shape') {
      expect(Array.isArray(mover.transform?.x)).toBe(true);
      if (Array.isArray(mover.transform?.x)) {
        expect(mover.transform.x[0].value).toBeCloseTo(0.2 * 1080, 1);
        expect(mover.transform.x[1].value).toBeCloseTo(0.8 * 1080, 1);
      }
      expect(typeof mover.transform?.y === 'object' && !Array.isArray(mover.transform?.y) && mover.transform?.y?.kind === 'spring').toBe(true);
      if (mover.transform?.y && !Array.isArray(mover.transform.y) && typeof mover.transform.y === 'object' && mover.transform.y.kind === 'spring') {
        expect(mover.transform.y.from).toBeCloseTo(0.3 * 1920, 1);
        expect(mover.transform.y.to).toBeCloseTo(0.6 * 1920, 1);
      }
    }

    const grp = layers.find((l) => l.id === 'grp');
    expect(grp?.type).toBe('group');
    if (grp?.type === 'group') {
      const inner = grp.children[0];
      expect(inner?.type).toBe('shape');
      if (inner?.type === 'shape') {
        expect(Array.isArray(inner.transform?.x)).toBe(true);
        if (Array.isArray(inner.transform?.x)) {
          // Inside GROUP, x remains normalized 0..1
          expect(inner.transform.x[0].value).toBeCloseTo(-0.2, 3);
          expect(inner.transform.x[1].value).toBeCloseTo(0.2, 3);
        }
      }
    }

    // Motion actually changes evaluated frame coordinates over time
    const f0 = evalSceneAt(res.doc!, 0.05);
    const f1 = evalSceneAt(res.doc!, 1.8);
    const m0 = f0.layers.find((l) => l.id === 'mover');
    const m1 = f1.layers.find((l) => l.id === 'mover');
    expect((m1?.transform.x ?? 0)).toBeGreaterThan((m0?.transform.x ?? 0) + 300);
  });

  it('converts CAMERA rotation from DSL degrees to IR radians and back in decompileToDsl', () => {
    const script = [
      'VIDEO 1080x1920 "Cam Rot" fps=30',
      'SCENE "tilt" duration=2.0',
      '  CAMERA zoom=1->1.1@0..2 rotation=-15->15@0..2:easeOutQuad',
      '  TEXT "Spin" x=0.5 y=0.5',
    ].join('\n');

    const res = parseDsl(script);
    expect(res.errors).toEqual([]);
    expect(res.ok).toBe(true);
    const camRot = res.doc!.scenes![0].camera?.rotation;
    expect(Array.isArray(camRot)).toBe(true);
    if (Array.isArray(camRot)) {
      expect(camRot[0].value).toBeCloseTo((-15 * Math.PI) / 180, 3);
      expect(camRot[1].value).toBeCloseTo((15 * Math.PI) / 180, 3);
    }

    const decompiled = decompileToDsl(res.doc!);
    expect(decompiled).toContain('rotation=-15->15@0..2:easeOutQuad');
    const reparsed = parseDsl(decompiled);
    expect(reparsed.ok).toBe(true);
    const camRot2 = reparsed.doc!.scenes![0].camera?.rotation;
    if (Array.isArray(camRot2)) {
      expect(camRot2[0].value).toBeCloseTo((-15 * Math.PI) / 180, 3);
      expect(camRot2[1].value).toBeCloseTo((15 * Math.PI) / 180, 3);
    }
  });

  it('parses and round-trips SPLIT_COMPARE directive as a first-class DSL layer', () => {
    const script = [
      'VIDEO 1080x1920 "Compare Demo" fps=30 theme=paper_editorial',
      'SCENE "bench" duration=3.0 backdrop=paper_grid',
      '  SPLIT_COMPARE x=0.5 y=0.52 w=0.84 h=0.38 splitRatio=0.35->0.65@0.2..2.2 reveal=0->1@0..0.8 leftTitle="Legacy" rightTitle="2D Forge" leftBadge="v1" rightBadge="v2" leftColor="#64748B" rightColor="#0EA5E9" bars="FPS:24:60:60:fps;RAM:420:95:500:MB"',
    ].join('\n');

    const res = parseDsl(script);
    expect(res.errors).toEqual([]);
    expect(res.schemaErrors).toEqual([]);
    expect(res.ok).toBe(true);
    const layer = res.doc!.scenes![0].layers[0];
    expect(layer?.type).toBe('splitCompare');
    if (layer?.type === 'splitCompare') {
      expect(layer.leftTitle).toBe('Legacy');
      expect(layer.rightTitle).toBe('2D Forge');
      expect(layer.bars).toHaveLength(2);
      expect(layer.bars[0]).toMatchObject({ label: 'FPS', leftValue: 24, rightValue: 60, maxValue: 60, unit: 'fps' });
    }

    const decompiled = decompileToDsl(res.doc!);
    expect(decompiled).toContain('SPLIT_COMPARE');
    const reparsed = parseDsl(decompiled);
    expect(reparsed.errors).toEqual([]);
    expect(reparsed.ok).toBe(true);
    expect(reparsed.doc!.scenes![0].layers[0]?.type).toBe('splitCompare');
  });

  it('strips outer markdown fences cleanly even with surrounding LLM text and inner CODE_BLOCK fences', () => {
    const wrapped = [
      'Here is your 2D Forge script:',
      '',
      '```dsl',
      'VIDEO 1080x1920 "Fenced With Code" fps=30',
      'SCENE "main" duration=2.5',
      '  CODE_BLOCK lang=ts x=0.5 y=0.45 w=0.8 h=0.25',
      '  ```ts',
      '  const ok = true;',
      '  ```',
      '```',
      'Hope this helps!',
    ].join('\n');

    const res = parseDsl(wrapped);
    expect(res.errors).toEqual([]);
    expect(res.schemaErrors).toEqual([]);
    expect(res.ok).toBe(true);
    const cb = res.doc!.scenes![0].layers[0];
    expect(cb?.type).toBe('code_block');
    if (cb?.type === 'code_block') {
      expect(cb.code).toContain('const ok = true;');
    }
  });
});

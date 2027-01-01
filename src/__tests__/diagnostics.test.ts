import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

import {
  DIAGNOSTIC_CODES,
  createDiagnostic,
  errorToDiagnostic,
  formatDiagnostic,
  inspectEvaluatedFrame,
} from '../core/diagnostics';
import { evalSceneAt } from '../core/evaluate';
import { EXPORT_RENDER_PROFILE, RENDER_PROFILES } from '../core/governor';
import { checkSceneLayout } from '../core/layoutChecker';
import { drawDebugOverlay } from '../core/render';
import {
  UNIT_CONTRACT,
  type LayerSpec,
  type SceneDocument,
  type ShapeLayerSpec,
} from '../core/schema';
import { DEMO_TECH_EXPLAIN } from '../demos/demoTechExplain';
import { buildAiFixReport } from '../dsl';

function makeDoc(layers: LayerSpec[], overrides: Partial<SceneDocument> = {}): SceneDocument {
  return {
    ...DEMO_TECH_EXPLAIN,
    id: 'diag-test-scene',
    duration: 3,
    audioCues: [],
    scenes: undefined,
    layers,
    ...overrides,
  };
}

function makeShape(
  id: string,
  x: number,
  y: number,
  extra: Partial<ShapeLayerSpec> = {},
): ShapeLayerSpec {
  return {
    id,
    type: 'shape',
    shape: 'rect',
    startTime: 0,
    endTime: 3,
    width: 200,
    height: 120,
    fill: '#38BDF8',
    transform: { x, y },
    ...extra,
  };
}

describe('diagnostics & unit contract', () => {
  it('inspectEvaluatedFrame accurately reports active layers, bounds, opacity, offscreen flags, and 3D face count', () => {
    const layers: LayerSpec[] = [
      {
        id: 'bg',
        type: 'background',
        startTime: 0,
        endTime: 3,
        style: 'solid',
        colors: ['#09090B'],
      },
      makeShape('visible-box', 540, 960),
      makeShape('offscreen-box', -450, 960),
      makeShape('future-box', 540, 960, { startTime: 2.5, endTime: 3 }),
      {
        id: 'cube-3d',
        type: 'solid25d',
        solid: 'box',
        startTime: 0,
        endTime: 3,
        size: 220,
        rotX: 0.4,
        rotY: 0.5,
        baseColor: '#22D3EE',
        transform: { x: 540, y: 760 },
      },
      {
        id: 'plane-3d',
        type: 'plane25d',
        startTime: 0,
        endTime: 3,
        width: 480,
        height: 260,
        tiltX: 0.3,
        tiltY: 0.1,
        gridDivisions: 4,
        fill: '#18181B',
        stroke: '#38BDF8',
        transform: { x: 540, y: 1200 },
      },
      {
        id: 'clipped-group',
        type: 'group',
        x: 0.5,
        y: 0.5,
        width: 0.4,
        height: 0.3,
        clip: true,
        startTime: 0,
        endTime: 3,
        children: [
          {
            id: 'grouped-offscreen-child',
            type: 'shape',
            shape: 'rect',
            startTime: 0,
            endTime: 3,
            width: 0.2,
            height: 0.1,
            fill: '#F59E0B',
            transform: { x: -2, y: 0 },
          },
        ],
      },
    ];

    const frame = evalSceneAt(makeDoc(layers), 1.0);
    const summary = inspectEvaluatedFrame(frame);

    expect(summary.sceneId).toBe('diag-test-scene');
    expect(summary.time).toBe(1.0);
    expect(summary.width).toBe(1080);
    expect(summary.height).toBe(1920);

    // future-box is inactive at t=1.0; nested child is flattened into summary.layers
    const byId = new Map(summary.layers.map((item) => [item.id, item]));
    expect(byId.has('future-box')).toBe(false);
    expect(byId.has('visible-box')).toBe(true);
    expect(byId.has('offscreen-box')).toBe(true);
    expect(byId.has('grouped-offscreen-child')).toBe(true);
    expect(summary.activeLayerCount).toBe(summary.layers.length);

    // Visible center box bounds match virtual pixels
    const visible = byId.get('visible-box')!;
    expect(visible.type).toBe('shape');
    expect(visible.offscreen).toBe(false);
    expect(visible.clipped).toBe(false);
    expect(visible.opacity).toBeCloseTo(1, 3);
    expect(visible.pixelBounds).not.toBeNull();
    expect(visible.centerPx?.x).toBeCloseTo(540, 0);
    expect(visible.centerPx?.y).toBeCloseTo(960, 0);

    // Unclipped offscreen layer is flagged in offscreenLayerIds
    const offscreen = byId.get('offscreen-box')!;
    expect(offscreen.offscreen).toBe(true);
    expect(offscreen.offscreenPercent).toBeGreaterThan(50);
    expect(summary.offscreenLayerIds).toContain('offscreen-box');

    // Child inside a clipped group is marked clipped and excluded from unclipped offscreenLayerIds
    const groupedChild = byId.get('grouped-offscreen-child')!;
    expect(groupedChild.parentId).toBe('clipped-group');
    expect(groupedChild.clipped).toBe(true);
    expect(summary.offscreenLayerIds).not.toContain('grouped-offscreen-child');

    // 3D face counts are computed accurately for solid25d (>0 visible faces) and plane25d (4*4*2 = 32)
    const cube = byId.get('cube-3d')!;
    const plane = byId.get('plane-3d')!;
    expect(cube.faceCount3D).toBeGreaterThan(0);
    expect(cube.faceCount3D).toBeLessThanOrEqual(6);
    expect(plane.faceCount3D).toBe(32);
    expect(summary.active3DFaceCount).toBe(cube.faceCount3D + plane.faceCount3D);
  });

  it('layoutChecker fix hints match UNIT_CONTRACT (px vs 0..1) without contradicting evaluate.ts', () => {
    // 1. Top-level shape overlapping header -> transform.y in px, height in px
    const topShape = makeShape('top-shape', 540, 120);

    // 2. Top-level mockup overlapping caption -> mixed unit layer: transform.y is px, height is 0..1
    const bottomMockup: LayerSpec = {
      id: 'bottom-mockup',
      type: 'mockup',
      device: 'phone',
      width: 0.45,
      height: 0.3,
      startTime: 0,
      endTime: 3,
      transform: { x: 540, y: 1700 },
    };

    // 3. Container stack + grouped child -> normalized 0..1 coordinates
    const containerStack: LayerSpec = {
      id: 'narrow-stack',
      type: 'stack',
      x: 0.5,
      y: 0.5,
      width: 0.2,
      height: 0.18,
      direction: 'row',
      gap: 0.04,
      padding: 0.02,
      startTime: 0,
      endTime: 3,
      children: [
        {
          id: 'stack-child-a',
          type: 'shape',
          shape: 'rect',
          width: 0.15,
          height: 0.08,
          fill: '#22D3EE',
          startTime: 0,
          endTime: 3,
          layout: { basis: 0.18 },
        },
        {
          id: 'stack-child-b',
          type: 'shape',
          shape: 'rect',
          width: 0.15,
          height: 0.08,
          fill: '#F59E0B',
          startTime: 0,
          endTime: 3,
          layout: { basis: 0.18 },
        },
      ],
    };

    const captionLayer: LayerSpec = {
      id: 'scene-caption',
      type: 'text',
      startTime: 0,
      endTime: 3,
      text: 'Bottom Caption',
      fontFamily: 'Inter',
      fontSize: 28,
      color: '#FFFFFF',
      maxWidth: 720,
      transform: { x: 540, y: 1760 },
    };

    const bgLayer: LayerSpec = {
      id: 'scene-bg',
      type: 'background',
      startTime: 0,
      endTime: 3,
      style: 'solid',
      colors: ['#09090B'],
    };

    const sceneLayers = [bgLayer, topShape, bottomMockup, containerStack];
    const diagnostics = checkSceneLayout(
      makeDoc(sceneLayers, {
        scenes: [
          {
            id: 'diag-layout-scene',
            duration: 3,
            layers: sceneLayers,
            caption: captionLayer,
          },
        ],
      }),
    );

    // Background layer must never trigger false-positive layout errors
    expect(diagnostics.some((d) => d.nodeId.includes('scene-bg'))).toBe(false);

    // Every layout diagnostic carries stage='LAYOUT', path, and fixHint
    expect(diagnostics.length).toBeGreaterThan(0);
    for (const diag of diagnostics) {
      expect(diag.stage).toBe('LAYOUT');
      expect(diag.path).toBeTruthy();
      expect(diag.fixHint).toBeTruthy();
    }

    // Top-level shape header overlap must report px delta on transform.y
    const shapeDiag = diagnostics.find(
      (d) => d.nodeId === 'top-shape' && d.code === 'LAYOUT_HEADER_OVERLAP',
    );
    expect(shapeDiag).toBeDefined();
    expect(shapeDiag!.fixHint).toMatch(/transform\.y by at least \d+px/);
    expect(shapeDiag!.fixHint).toContain('top-level transform.y is px');

    // Top-level mockup caption overlap must report px for transform.y AND normalized 0..1 for height
    const mockupDiag = diagnostics.find(
      (d) => d.nodeId === 'bottom-mockup' && d.code === 'LAYOUT_CAPTION_OVERLAP',
    );
    expect(mockupDiag).toBeDefined();
    expect(mockupDiag!.fixHint).toMatch(/transform\.y by at least \d+px/);
    expect(mockupDiag!.fixHint).toContain('reduce height (normalized 0..1)');

    // Stack overflow must report normalized 0..1 units
    const stackDiag = diagnostics.find(
      (d) => d.nodeId === 'narrow-stack' && d.code === 'LAYOUT_STACK_OVERFLOW',
    );
    expect(stackDiag).toBeDefined();
    expect(stackDiag!.fixHint).toContain('(normalized 0..1)');

    // Verify UNIT_CONTRACT covers all 17 layer types and agrees with the above
    expect(Object.keys(UNIT_CONTRACT.layers)).toHaveLength(17);
    expect(UNIT_CONTRACT.layers.shape.positionUnit).toBe('px (top-level) | 0..1 (in group/stack)');
    expect(UNIT_CONTRACT.layers.mockup.positionUnit).toBe('px (top-level) | 0..1 (in group/stack)');
    expect(UNIT_CONTRACT.layers.mockup.sizeUnit).toBe('0..1');
    expect(UNIT_CONTRACT.layers.code_block.sizeUnit).toBe('0..1');
    expect(UNIT_CONTRACT.layers.speech_bubble.sizeUnit).toBe('0..1');
    expect(UNIT_CONTRACT.layers.gauge.sizeUnit).toBe('0..1');
    expect(UNIT_CONTRACT.layers.group.positionUnit).toBe('0..1');
    expect(UNIT_CONTRACT.layers.stack.positionUnit).toBe('0..1');

    // Verify JSON AI Fix Report header never claims all coordinates are 0..1
    const jsonReport = buildAiFixReport({
      mode: 'json',
      source: '{}',
      layoutDiagnostics: diagnostics,
    });
    expect(jsonReport).toContain('top-level transform.x/y');
    expect(jsonReport).toContain('are raw px (0..width, 0..height)');
    expect(jsonReport).toContain('mockup/code_block/speech_bubble/gauge width & height are normalized 0..1');
    expect(jsonReport).not.toContain('All positions and sizes use normalized 0..1 coordinates');
    expect(jsonReport).toContain('[LAYOUT:LAYOUT_HEADER_OVERLAP]');
  });

  it('formats structured stage-tagged diagnostics consistently', () => {
    const diag = createDiagnostic({
      stage: 'EXPORT',
      severity: 'error',
      code: DIAGNOSTIC_CODES.EXPORT_RUNTIME_FAILED,
      path: 'exportWorker',
      message: 'Muxer write failed',
      fixHint: 'Retry export',
    });
    expect(formatDiagnostic(diag)).toBe(
      '[EXPORT:EXPORT_RUNTIME_FAILED] (exportWorker) Muxer write failed Fix: Retry export',
    );

    const fromErr = errorToDiagnostic('AUDIO', DIAGNOSTIC_CODES.AUDIO_MUTE_FAILED, new Error('Blocked'));
    expect(fromErr.stage).toBe('AUDIO');
    expect(fromErr.code).toBe('AUDIO_MUTE_FAILED');
    expect(fromErr.message).toBe('Blocked');
  });

  it('drawDebugOverlay strictly no-ops in EXPORT_RENDER_PROFILE and draws cleanly in preview profiles', () => {
    const frame = evalSceneAt(makeDoc([makeShape('hero', 540, 960)]), 0.5);
    let drawCalls = 0;
    let saves = 0;
    let restores = 0;

    const makeMockCtx = () =>
      new Proxy(
        {},
        {
          get(_target, key) {
            if (key === 'canvas') return { width: 1080, height: 1920 };
            if (key === 'save') {
              return () => {
                saves++;
                drawCalls++;
              };
            }
            if (key === 'restore') {
              return () => {
                restores++;
                drawCalls++;
              };
            }
            if (key === 'measureText') return () => ({ width: 80 });
            return () => {
              drawCalls++;
            };
          },
          set() {
            return true;
          },
        },
      ) as CanvasRenderingContext2D;

    // Export profile must never draw anything
    drawDebugOverlay(makeMockCtx(), frame, EXPORT_RENDER_PROFILE);
    expect(drawCalls).toBe(0);

    // Preview profile draws bounding boxes/safe zones with balanced save/restore
    drawDebugOverlay(makeMockCtx(), frame, RENDER_PROFILES.eco);
    expect(drawCalls).toBeGreaterThan(0);
    expect(saves).toBeGreaterThan(0);
    expect(saves).toBe(restores);
  });

  it('enforces Zero-React Core Wall: zero react, window, document, or AudioContext imports in src/core/', () => {
    const coreDir = join(process.cwd(), 'src', 'core');
    const files = readdirSync(coreDir).filter((file) => file.endsWith('.ts') || file.endsWith('.tsx'));
    expect(files.length).toBeGreaterThan(0);

    const forbiddenImportRe =
      /\b(?:import|export)\b[^;\n]*\bfrom\s*['"](?:react|react-dom|window|document|audio-context)[^'"]*['"]/i;
    const forbiddenDomGlobalsRe = /\b(?:window|AudioContext|webkitAudioContext)\b/;
    const bareDocumentRe = /(?<![.\w])document\b(?!\s*\??:)/;

    for (const file of files) {
      const content = readFileSync(join(coreDir, file), 'utf8');
      expect(forbiddenImportRe.test(content), `${file} must not import React/DOM modules`).toBe(false);
      // Strip comments before checking for runtime identifier references
      const withoutComments = content
        .replace(/\/\*[\s\S]*?\*\//g, '')
        .replace(/\/\/[^\n]*/g, '');
      expect(
        forbiddenDomGlobalsRe.test(withoutComments),
        `${file} must not reference window or AudioContext`,
      ).toBe(false);
      expect(
        bareDocumentRe.test(withoutComments),
        `${file} must not reference bare global document`,
      ).toBe(false);
    }
  });
});

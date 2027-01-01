import { describe, expect, it } from 'vitest';

import { checkSceneLayout } from '../core/layoutChecker';
import { evalSceneAt } from '../core/evaluate';
import { drawEvaluatedFrame } from '../core/render';
import type { LayerSpec, SceneDocument, SceneSegment, ShapeLayerSpec, TextLayerSpec } from '../core/schema';
import { DEMO_TECH_EXPLAIN } from '../demos/demoTechExplain';
import { EXPORT_RENDER_PROFILE } from '../core/governor';

function box(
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
    width: 180,
    height: 140,
    fill: '#fff',
    transform: { x, y },
    ...extra,
  } as ShapeLayerSpec;
}

function doc(layers: LayerSpec[], caption?: TextLayerSpec): SceneDocument {
  const scene: SceneSegment = { id: 'layout', duration: 3, layers, caption };
  return {
    ...DEMO_TECH_EXPLAIN,
    duration: 3,
    audioCues: [],
    layers,
    scenes: caption ? [scene] : undefined,
  };
}

describe('motion-aware layout diagnostics', () => {
  it('reports normalized caption, header, offscreen, stack, sibling, and 3D fixes', () => {
    const caption: TextLayerSpec = {
      id: 'caption',
      type: 'text',
      startTime: 0,
      endTime: 3,
      text: 'Footer',
      fontFamily: 'Inter',
      fontSize: 28,
      color: '#fff',
      maxWidth: 700,
      transform: { x: 540, y: 1800 },
    };
    const siblings = [box('overlap-a', 400, 900), box('overlap-b', 400, 900)];
    const stacked: LayerSpec = {
      id: 'overflow',
      type: 'stack',
      x: 0.5,
      y: 0.5,
      width: 0.2,
      height: 0.2,
      direction: 'row',
      gap: 0.03,
      padding: 0.01,
      startTime: 0,
      endTime: 3,
      children: [{ ...box('slot-a', 0, 0), layout: { basis: 0.2 } }, { ...box('slot-b', 0, 0), layout: { basis: 0.2 } }],
    };
    const planes: LayerSpec[] = [0, 1].map((index) => ({
      id: `plane-${index}`,
      type: 'plane25d',
      startTime: 0,
      endTime: 3,
      width: 700,
      height: 400,
      tiltX: 0,
      tiltY: 0,
      fill: '#000',
      stroke: '#fff',
      transform: { x: 540, y: 900 },
    }));
    const diagnostics = checkSceneLayout(doc([
      box('header-hit', 540, 100),
      box('caption-hit', 540, 1780),
      ...siblings,
      box('offscreen', -400, 900),
      stacked,
      ...planes,
    ], caption));
    const codes = new Set(diagnostics.map((diagnostic) => diagnostic.code));
    expect(codes).toContain('LAYOUT_CAPTION_OVERLAP');
    expect(codes).toContain('LAYOUT_HEADER_OVERLAP');
    expect(codes).toContain('LAYOUT_OFFSCREEN_CLIP');
    expect(codes).toContain('LAYOUT_STACK_OVERFLOW');
    expect(codes).toContain('LAYOUT_SIBLING_OVERLAP');
    expect(codes).toContain('LAYOUT_3D_PROXIMITY');
    const headerDiag = diagnostics.find((d) => d.code === 'LAYOUT_HEADER_OVERLAP' && d.nodeId === 'header-hit');
    const stackDiag = diagnostics.find((d) => d.code === 'LAYOUT_STACK_OVERFLOW' && d.nodeId === 'overflow');
    expect(headerDiag?.stage).toBe('LAYOUT');
    expect(headerDiag?.message).toMatch(/transform\.y by at least \d+px/);
    expect(stackDiag?.message).toContain('(normalized 0..1)');
  });

  it('samples a moving offscreen violation at its intermediate keyframe', () => {
    const moving = box('moving', 300, 900);
    moving.transform = {
      x: [
        { t: 0, value: 300 },
        { t: 1.5, value: -100 },
        { t: 3, value: 300 },
      ],
      y: 900,
    };
    const diagnostic = checkSceneLayout(doc([moving])).find((item) => item.code === 'LAYOUT_OFFSCREEN_CLIP');
    expect(diagnostic?.t).toBe(1.5);
    expect(diagnostic?.message).toContain('@ t=1.5s');
  });

  it('uses projected hull bounds when checking 2.5D objects', () => {
    const plane: LayerSpec = {
      id: 'outside-plane',
      type: 'plane25d',
      startTime: 0,
      endTime: 3,
      width: 600,
      height: 300,
      tiltX: 0.2,
      tiltY: 0.1,
      fill: '#000',
      stroke: '#fff',
      transform: { x: -500, y: 900 },
    };
    const solid: LayerSpec = {
      id: 'outside-solid',
      type: 'solid25d',
      solid: 'box',
      startTime: 0,
      endTime: 3,
      size: 250,
      rotX: 0.2,
      rotY: 0.3,
      baseColor: '#fff',
      transform: { x: -500, y: 900 },
    };
    const diagnostics = checkSceneLayout(doc([plane, solid]));
    expect(diagnostics.some((item) => item.code === 'LAYOUT_OFFSCREEN_CLIP' && item.nodeId === 'outside-plane')).toBe(true);
    expect(diagnostics.some((item) => item.code === 'LAYOUT_OFFSCREEN_CLIP' && item.nodeId === 'outside-solid')).toBe(true);
  });

  it('honors overlap opt-outs, decoration roles, and footer-only bottom placement', () => {
    const allowed = box('allowed', 540, 900, { allowOverlap: true });
    const peer = box('peer', 540, 900);
    const decoration = box('decoration', -400, 900, { role: 'decoration' });
    const footer = box('footer', 540, 1850, { role: 'footer' });
    const diagnostics = checkSceneLayout(doc([allowed, peer, decoration, footer]));
    expect(diagnostics.some((item) => item.code === 'LAYOUT_SIBLING_OVERLAP')).toBe(false);
    expect(diagnostics.some((item) => item.nodeId === 'decoration' && item.code === 'LAYOUT_OFFSCREEN_CLIP')).toBe(false);
    expect(diagnostics.some((item) => item.nodeId === 'footer' && item.code === 'LAYOUT_CAPTION_OVERLAP')).toBe(false);
  });

  it('renders nested clipped groups and stacks with balanced canvas save/restore', () => {
    const child = box('child', 0, 0);
    const stack: LayerSpec = {
      id: 'stack',
      type: 'stack',
      x: 0.5,
      y: 0.5,
      width: 0.4,
      height: 0.3,
      direction: 'row',
      clip: { radius: 12 },
      startTime: 0,
      endTime: 3,
      children: [child],
    };
    const group: LayerSpec = {
      id: 'group',
      type: 'group',
      x: 0.5,
      y: 0.5,
      width: 0.5,
      height: 0.4,
      clip: true,
      startTime: 0,
      endTime: 3,
      children: [stack],
    };
    const frame = evalSceneAt(doc([group]), 1);
    let saves = 0;
    let restores = 0;
    let clips = 0;
    const ctx = new Proxy({}, {
      get(_target, key) {
        if (key === 'canvas') return { width: 1080, height: 1920 };
        if (key === 'save') return () => { saves++; };
        if (key === 'restore') return () => { restores++; };
        if (key === 'clip') return () => { clips++; };
        if (key === 'globalAlpha') return 1;
        if (key === 'measureText') return () => ({ width: 20 });
        if (key === 'createLinearGradient' || key === 'createRadialGradient') return () => ({ addColorStop() {} });
        return () => {};
      },
      set() {
        return true;
      },
    }) as CanvasRenderingContext2D;
    drawEvaluatedFrame(ctx, frame, {}, EXPORT_RENDER_PROFILE);
    expect(clips).toBe(2);
    expect(saves).toBe(restores);
  });
});

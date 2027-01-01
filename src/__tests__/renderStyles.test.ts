import { describe, expect, it, vi } from 'vitest';

import { evalSceneAt } from '../core/evaluate';
import { EXPORT_RENDER_PROFILE, RENDER_PROFILES } from '../core/governor';
import { drawEvaluatedFrame } from '../core/render';
import type { SceneDocument } from '../core/schema';

function styledDoc(): SceneDocument {
  return {
    schemaVersion: 1,
    id: 'style-test',
    title: 'Style Test',
    width: 400,
    height: 800,
    fps: 30,
    duration: 1,
    seed: 1,
    layers: [{
      id: 'styled',
      type: 'shape',
      shape: 'rect',
      startTime: 0,
      endTime: 1,
      width: 0.3,
      height: 0.2,
      transform: { x: 0.5, y: 0.5 },
      shadow: { color: '#000', blur: 0.05, offsetX: 0.01, offsetY: 0.02 },
      strokeDash: [0.02, 0.01],
      fillGradient: {
        type: 'linear',
        angle: 45,
        stops: [{ offset: 0, color: '#000' }, { offset: 1, color: '#fff' }],
      },
    }],
  };
}

function contextProbe() {
  const lineDashes: number[][] = [];
  const shadowBlurs: number[] = [];
  const gradients: Array<{ addColorStop: ReturnType<typeof vi.fn> }> = [];
  const fillText = vi.fn();
  const target: Record<string, unknown> = {
    canvas: { width: 400, height: 800 },
    globalAlpha: 1,
    direction: 'ltr',
    measureText: (text: string) => ({ width: [...text].length * 10 }),
    setLineDash: (dash: number[]) => lineDashes.push([...dash]),
    createLinearGradient: () => {
      const gradient = { addColorStop: vi.fn() };
      gradients.push(gradient);
      return gradient;
    },
    createRadialGradient: () => {
      const gradient = { addColorStop: vi.fn() };
      gradients.push(gradient);
      return gradient;
    },
    fillText,
  };
  const ctx = new Proxy(target, {
    get(object, key) {
      if (key in object) return object[key as string];
      return vi.fn();
    },
    set(object, key, value) {
      if (key === 'shadowBlur') shadowBlurs.push(value as number);
      object[key as string] = value;
      return true;
    },
  });
  return {
    ctx: ctx as unknown as CanvasRenderingContext2D,
    lineDashes,
    shadowBlurs,
    gradients,
    fillText,
  };
}

describe('optional 2D layer styles', () => {
  it('scales style fractions, skips shadows in eco, and restores dash state', () => {
    const frame = evalSceneAt(styledDoc(), 0.5);
    expect(evalSceneAt(styledDoc(), 0.5)).toEqual(frame);
    const layer = frame.layers[0];
    expect(layer.strokeDash).toEqual([8, 4]);
    expect(layer.shadow).toMatchObject({ blur: 20, offsetX: 4, offsetY: 8 });

    const probe = contextProbe();
    drawEvaluatedFrame(probe.ctx, frame, {}, RENDER_PROFILES.eco);
    expect(probe.shadowBlurs).not.toContain(20);
    expect(probe.lineDashes.at(-1)).toEqual([]);
    expect(probe.gradients).toHaveLength(1);
    expect(probe.gradients[0].addColorStop).toHaveBeenCalledTimes(2);
  });

  it('enables shadows with the export profile and renders bidi bubble text without slicing graphemes', () => {
    const probe = contextProbe();
    const frame = evalSceneAt({
      ...styledDoc(),
      layers: [{
        id: 'bubble',
        type: 'speech_bubble',
        startTime: 0,
        endTime: 1,
        width: 0.6,
        height: 0.28,
        text: 'مرحبا 👩🏽‍💻 বাংলা',
        revealProgress: 0.45,
        shadow: { blur: 0.04 },
        transform: { x: 0.5, y: 0.5 },
      }],
    }, 0.5);
    drawEvaluatedFrame(probe.ctx, frame, {}, EXPORT_RENDER_PROFILE);
    expect(probe.shadowBlurs).toContain(16);
    expect(probe.fillText.mock.calls.map(([text]) => text).join('')).toContain('👩🏽‍💻');
    expect(RENDER_PROFILES.eco.enableShadows).toBe(false);
    expect(EXPORT_RENDER_PROFILE.enableShadows).toBe(true);
  });
});

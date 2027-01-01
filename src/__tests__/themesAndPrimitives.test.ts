import { describe, expect, it } from 'vitest';

import { evalSceneAt } from '../core/evaluate';
import { tokenizeCode } from '../core/codeTokenizer';
import { checkSceneLayout } from '../core/layoutChecker';
import { validateSceneDocument } from '../core/schema';
import { layoutMultilineText } from '../core/textLayout';
import { THEME_IDS, THEME_TOKENS } from '../core/themes';
import type { LayerSpec, SceneDocument } from '../core/schema';

function documentWith(layers: LayerSpec[], patch: Partial<SceneDocument> = {}): SceneDocument {
  return {
    schemaVersion: 1,
    id: 'feature-test',
    title: 'Feature Test',
    width: 400,
    height: 800,
    fps: 30,
    duration: 3,
    seed: 41,
    audioCues: [],
    layers,
    ...patch,
  };
}

describe('themes and added layer schema', () => {
  it('exposes exactly five themes with complete tokens and keeps omission on the legacy path', () => {
    expect(THEME_IDS).toEqual([
      'dark_slate',
      'paper_editorial',
      'manga_ink',
      'terminal_dark',
      'warm_sunset',
    ]);
    expect(Object.keys(THEME_TOKENS).sort()).toEqual([...THEME_IDS].sort());
    for (const tokens of Object.values(THEME_TOKENS)) {
      expect(Object.keys(tokens).sort()).toEqual(['accent', 'border', 'caption', 'color', 'grid', 'surface', 'text']);
    }

    const legacy = documentWith([]);
    expect(Object.hasOwn(evalSceneAt(legacy, 1), 'theme')).toBe(false);
    const themed = documentWith([], {
      theme: 'dark_slate',
      scenes: [{
        id: 'one',
        duration: 3,
        theme: 'paper_editorial',
        layers: [{ id: 'scene-shape', type: 'shape', shape: 'rect', startTime: 0, endTime: 3 }],
      }],
    });
    expect(validateSceneDocument(themed).ok).toBe(true);
    expect(evalSceneAt(themed, 1).theme).toBe('paper_editorial');
  });

  it('accepts all four deterministic backdrop styles and seeds procedural variants', () => {
    const styles = ['paper_grid', 'dot_matrix', 'speed_lines', 'gradient_mesh'] as const;
    for (const style of styles) {
      const doc = documentWith([{
        id: style,
        type: 'background',
        startTime: 0,
        endTime: 3,
        style,
        colors: ['#121212', '#89ABCD'],
      }]);
      expect(validateSceneDocument(doc).ok).toBe(true);
      const a = evalSceneAt(doc, 1);
      const b = evalSceneAt(doc, 1);
      expect(a).toEqual(b);
      expect(a.layers[0].type).toBe('background');
      if (style === 'speed_lines' || style === 'gradient_mesh') {
        expect(a.layers[0]).toMatchObject({ seed: 41, style });
      }
    }
  });

  it('evaluates new primitives, keyframed gauge values, extended wave modes, and normalized bounds', () => {
    const layers: LayerSpec[] = [
      { id: 'mockup', type: 'mockup', startTime: 0, endTime: 3, transform: { x: 200, y: 400 }, width: 0.2, height: 0.16, device: 'browser', title: 'Hello' },
      { id: 'code', type: 'code_block', startTime: 0, endTime: 3, transform: { x: 200, y: 400 }, width: 0.28, height: 0.18, code: 'const x = 4;', language: 'ts', highlightLines: [1] },
      { id: 'bubble', type: 'speech_bubble', startTime: 0, endTime: 3, transform: { x: 200, y: 400 }, width: 0.24, height: 0.12, text: 'مرحبا 👩🏽‍💻 বাংলা', revealProgress: 0.5 },
      { id: 'gauge', type: 'gauge', startTime: 0, endTime: 3, transform: { x: 200, y: 400 }, width: 0.18, height: 0.14, value: [{ t: 0, value: 0 }, { t: 3, value: 100 }], label: 'Load' },
      {
        id: 'wave',
        type: 'shape',
        shape: 'wave',
        startTime: 0,
        endTime: 3,
        transform: { x: 200, y: 400 },
        width: 120,
        height: 40,
        wave: { length: 120, amplitude: 40, cycles: 2, phaseSpeed: 1, mode: 'bars', barCount: 18, fillOpacity: 0.4, mirror: true },
      },
    ];
    const doc = documentWith(layers);
    expect(validateSceneDocument(doc).ok).toBe(true);
    const first = evalSceneAt(doc, 1.5);
    expect(first).toEqual(evalSceneAt(doc, 1.5));
    const gauge = first.layers.find((layer) => layer.id === 'gauge');
    expect(gauge).toMatchObject({ type: 'gauge', value: 50 });
    expect(first.layers.find((layer) => layer.id === 'wave')).toMatchObject({
      type: 'shape',
      wave: { mode: 'bars', barCount: 18, mirror: true },
    });
    for (const layer of first.layers) {
      expect(layer.bounds).toBeDefined();
      expect(layer.bounds!.x).toBeGreaterThanOrEqual(0);
      expect(layer.bounds!.y).toBeGreaterThanOrEqual(0);
      expect(layer.bounds!.x + layer.bounds!.width).toBeLessThanOrEqual(1);
      expect(layer.bounds!.y + layer.bounds!.height).toBeLessThanOrEqual(1);
    }
    expect(checkSceneLayout(doc).some((item) => item.code === 'LAYOUT_OFFSCREEN_CLIP')).toBe(false);
    const clipped = checkSceneLayout(documentWith([{
      id: 'offscreen-mockup',
      type: 'mockup',
      startTime: 0,
      endTime: 3,
      transform: { x: 390, y: 400 },
      width: 0.5,
      height: 0.2,
    }])).find((item) => item.code === 'LAYOUT_OFFSCREEN_CLIP');
    expect(clipped?.message).toContain('normalized 0..1');
  });

  it('omits scene captions when hideCaptionBar is true and honors a local false override', () => {
    const caption = {
      id: 'caption',
      type: 'text' as const,
      startTime: 0,
      endTime: 3,
      text: 'Caption',
      fontFamily: 'Inter' as const,
      fontSize: 20,
      color: '#fff',
      maxWidth: 200,
      role: 'footer' as const,
    };
    const doc = documentWith([], {
      hideCaptionBar: true,
      scenes: [
        { id: 'hidden', duration: 1.5, layers: [{ id: 'a', type: 'shape', shape: 'rect', startTime: 0, endTime: 1.5 }], caption },
        { id: 'shown', duration: 1.5, layers: [{ id: 'b', type: 'shape', shape: 'rect', startTime: 0, endTime: 1.5 }], caption, hideCaptionBar: false },
      ],
    });
    expect(evalSceneAt(doc, 0.5).layers.some((layer) => layer.id === 'caption')).toBe(false);
    expect(evalSceneAt(doc, 2).layers.some((layer) => layer.id === 'caption')).toBe(true);
  });

  it('tokenizes code linearly and wraps combined Bangla/Arabic/emoji graphemes intact', () => {
    expect(tokenizeCode('const answer = "42"; // demo', 'ts').map((token) => token.kind)).toContain('keyword');
    expect(tokenizeCode('const answer = "42"; // demo', 'ts').map((token) => token.kind)).toContain('comment');
    const emoji = '👩🏽‍💻';
    const wrapped = layoutMultilineText(
      { text: `${emoji}X`, maxWidth: 4, fontSize: 12 },
      { measureWidth: (text) => [...text].length * 10 },
    );
    expect(wrapped.lines.map((line) => line.text)).toEqual([emoji, 'X']);
  });
});

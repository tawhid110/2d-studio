import { describe, expect, it } from 'vitest';

import {
  detectTextDirection,
  layoutMultilineText,
  type TextMeasurer,
} from '../core/textLayout';

// Deterministic fixed-width mock measurer: 10px per character
const monoMeasurer: TextMeasurer = {
  measureWidth: (text: string) => Array.from(text).length * 10,
};

describe('Multiline wrapping, bidi direction, and per-line clipping rects', () => {
  it('wraps multiline English text within maxWidth and preserves explicit newlines', () => {
    const layout = layoutMultilineText(
      {
        text: 'Harmonic resonance works cleanly\nLine two',
        maxWidth: 160,
        fontSize: 20,
        align: 'left',
        direction: 'auto',
      },
      monoMeasurer,
    );

    expect(layout.direction).toBe('ltr');
    expect(layout.lines.length).toBeGreaterThanOrEqual(3);
    for (const line of layout.lines) {
      expect(line.width).toBeLessThanOrEqual(160);
    }
    expect(layout.lines[layout.lines.length - 1].text).toBe('Line two');
  });

  it('auto-detects RTL Arabic text and clips from right-to-left during reveal', () => {
    const arabic = 'أداء فائق السرعة';
    expect(detectTextDirection(arabic, 'auto')).toBe('rtl');
    expect(detectTextDirection('Hello World', 'auto')).toBe('ltr');
    expect(detectTextDirection('তরঙ্গ ও কম্পাঙ্ক', 'auto')).toBe('ltr');

    const halfReveal = layoutMultilineText(
      {
        text: arabic,
        maxWidth: 400,
        fontSize: 24,
        align: 'start',
        direction: 'auto',
        revealAtLine: 0.5,
      },
      monoMeasurer,
    );

    expect(halfReveal.direction).toBe('rtl');
    expect(halfReveal.lines).toHaveLength(1);
    const line = halfReveal.lines[0];
    expect(line.direction).toBe('rtl');
    // Logical 'start' for RTL aligns to the right edge of maxWidth
    expect(line.x + line.width).toBeCloseTo(400, 4);
    // Clip rect width is 50% of measured width and anchored at the RIGHT edge of the line
    expect(line.clipRect.width).toBeCloseTo(line.width * 0.5, 4);
    expect(line.clipRect.x).toBeCloseTo(line.x + line.width * 0.5, 4);
  });

  it('unmasks LTR lines from left-to-right proportionally to revealAtLine', () => {
    const layout = layoutMultilineText(
      {
        text: 'Alpha\nBeta',
        maxWidth: 300,
        fontSize: 20,
        align: 'left',
        direction: 'ltr',
        revealAtLine: (idx) => (idx === 0 ? 1.0 : 0.25),
      },
      monoMeasurer,
    );

    expect(layout.lines).toHaveLength(2);
    expect(layout.lines[0].clipRect.x).toBe(0);
    expect(layout.lines[0].clipRect.width).toBe(layout.lines[0].width);
    expect(layout.lines[1].clipRect.x).toBe(0);
    expect(layout.lines[1].clipRect.width).toBeCloseTo(layout.lines[1].width * 0.25, 4);
  });
});

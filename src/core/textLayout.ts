/**
 * Multiline wrapping + bidi (LTR/RTL) text layout with per-line clipping rects.
 * Works identically on Canvas 2D, OffscreenCanvas 2D, and deterministic Vitest measurers.
 * Zero React or DOM-only dependencies.
 */

import { clamp } from './math';
import type { TextAlignMode, TextDirection } from './schema';

export interface TextMeasurer {
  measureWidth(text: string): number;
}

export interface ClipRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface LayoutLine {
  index: number;
  text: string;
  x: number;
  y: number;
  baselineY: number;
  width: number;
  height: number;
  direction: 'ltr' | 'rtl';
  revealProgress: number;
  clipRect: ClipRect;
}

export interface TextLayoutResult {
  direction: 'ltr' | 'rtl';
  lines: LayoutLine[];
  totalWidth: number;
  totalHeight: number;
}

export interface TextLayoutOptions {
  text: string;
  maxWidth: number;
  fontSize: number;
  lineHeightMultiplier?: number;
  align?: TextAlignMode;
  direction?: TextDirection;
  /** Optional per-line reveal progress [0..1] (either scalar or function of line index) */
  revealAtLine?: number | ((lineIndex: number, lineCount: number) => number);
}

// Strong RTL Unicode ranges: Hebrew, Arabic, Syriac, Thaana, Arabic Presentation Forms
const RTL_CHAR_RE = /[\u0590-\u05FF\u0600-\u06FF\u0700-\u074F\u0750-\u077F\u0780-\u07BF\u08A0-\u08FF\uFB50-\uFDFF\uFE70-\uFEFF]/;
const LTR_CHAR_RE = /[A-Za-z\u00C0-\u024F\u0980-\u09FF\u0900-\u097F\u0400-\u04FF]/;

/**
 * Detects base paragraph direction by first strong directional character (UAX #9 P2/P3 rule).
 */
export function detectTextDirection(text: string, hint: TextDirection = 'auto'): 'ltr' | 'rtl' {
  if (hint === 'ltr' || hint === 'rtl') return hint;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (RTL_CHAR_RE.test(ch)) return 'rtl';
    if (LTR_CHAR_RE.test(ch)) return 'ltr';
  }
  return 'ltr';
}

/**
 * Resolves logical alignment ('start'/'end') against resolved bidi direction.
 */
export function resolveHorizontalAlign(
  align: TextAlignMode,
  direction: 'ltr' | 'rtl',
): 'left' | 'center' | 'right' {
  if (align === 'start') return direction === 'rtl' ? 'right' : 'left';
  if (align === 'end') return direction === 'rtl' ? 'left' : 'right';
  return align;
}

function graphemeClusters(text: string): string[] {
  const codePoints = Array.from(text);
  const clusters: string[] = [];
  let regionalCount = 0;
  for (let i = 0; i < codePoints.length; i++) {
    const point = codePoints[i];
    const code = point.codePointAt(0) ?? 0;
    const isMark = /\p{Mark}/u.test(point);
    const isVariation = code === 0xfe0e || code === 0xfe0f;
    const isModifier = code >= 0x1f3fb && code <= 0x1f3ff;
    const isRegional = code >= 0x1f1e6 && code <= 0x1f1ff;
    const joinsPrevious = isMark || isVariation || isModifier || point === '\u200d' ||
      clusters[clusters.length - 1]?.endsWith('\u200d') ||
      (isRegional && regionalCount % 2 === 1);
    if (joinsPrevious && clusters.length > 0) {
      clusters[clusters.length - 1] += point;
    } else {
      clusters.push(point);
    }
    regionalCount = isRegional ? regionalCount + 1 : 0;
  }
  return clusters;
}

function wrapParagraph(
  paragraph: string,
  maxWidth: number,
  measurer: TextMeasurer,
): string[] {
  if (paragraph.length === 0) return [''];
  if (measurer.measureWidth(paragraph) <= maxWidth) {
    return [paragraph];
  }

  const tokens = paragraph.split(/(\s+)/).filter((tok) => tok.length > 0);
  const lines: string[] = [];
  let current = '';

  const pushOversizedWord = (word: string) => {
    let chunk = '';
    for (const ch of graphemeClusters(word)) {
      const candidate = chunk + ch;
      if (chunk.length > 0 && measurer.measureWidth(candidate) > maxWidth) {
        lines.push(chunk);
        chunk = ch;
      } else {
        chunk = candidate;
      }
    }
    current = chunk;
  };

  for (const token of tokens) {
    const isSpace = /^\s+$/.test(token);
    if (isSpace) {
      if (current.length === 0) continue;
      if (measurer.measureWidth(current + token) <= maxWidth) {
        current += token;
      }
      continue;
    }

    const candidate = current.length > 0 ? current + token : token;
    if (measurer.measureWidth(candidate) <= maxWidth) {
      current = candidate;
    } else if (current.trim().length > 0) {
      lines.push(current.trimEnd());
      if (measurer.measureWidth(token) <= maxWidth) {
        current = token;
      } else {
        current = '';
        pushOversizedWord(token);
      }
    } else {
      pushOversizedWord(token);
    }
  }

  if (current.trimEnd().length > 0 || lines.length === 0) {
    lines.push(current.trimEnd());
  }

  return lines;
}

/**
 * Computes multiline wrapped text layout with bidi directionality and per-line reveal clip rects.
 * Coordinates are in local block space where (0, 0) is the top-left of the text box of width `maxWidth`.
 */
export function layoutMultilineText(
  options: TextLayoutOptions,
  measurer: TextMeasurer,
): TextLayoutResult {
  const safeMaxWidth = Math.max(16, options.maxWidth);
  const lineHeight = options.fontSize * (options.lineHeightMultiplier ?? 1.25);
  const baseDirection = detectTextDirection(options.text, options.direction ?? 'auto');
  const align = resolveHorizontalAlign(options.align ?? 'start', baseDirection);

  const paragraphs = options.text.replace(/\r\n/g, '\n').split('\n');
  const rawLines: { text: string; dir: 'ltr' | 'rtl' }[] = [];

  for (const para of paragraphs) {
    const paraDir =
      options.direction && options.direction !== 'auto'
        ? options.direction
        : detectTextDirection(para, 'auto');
    const wrapped = wrapParagraph(para, safeMaxWidth, measurer);
    for (const lineText of wrapped) {
      rawLines.push({ text: lineText, dir: paraDir });
    }
  }

  let maxMeasuredWidth = 0;
  const lineCount = rawLines.length;
  const lines: LayoutLine[] = rawLines.map((entry, idx) => {
    const measuredWidth = measurer.measureWidth(entry.text);
    if (measuredWidth > maxMeasuredWidth) {
      maxMeasuredWidth = measuredWidth;
    }

    let x = 0;
    if (align === 'center') {
      x = (safeMaxWidth - measuredWidth) * 0.5;
    } else if (align === 'right') {
      x = safeMaxWidth - measuredWidth;
    }

    const y = idx * lineHeight;
    const baselineY = y + options.fontSize * 0.86;

    const rawReveal =
      typeof options.revealAtLine === 'function'
        ? options.revealAtLine(idx, lineCount)
        : options.revealAtLine ?? 1;
    const revealProgress = clamp(rawReveal, 0, 1);

    // Pad clip vertically slightly for ascenders/descenders and Bengali matra/diacritics
    const padTop = options.fontSize * 0.22;
    const padBottom = options.fontSize * 0.26;
    const clipHeight = lineHeight + padTop + padBottom;
    const clipWidth = measuredWidth * revealProgress;

    // RTL lines unmask from right edge leftward; LTR lines unmask from left edge rightward
    const clipX = entry.dir === 'rtl' ? x + (measuredWidth - clipWidth) : x;

    return {
      index: idx,
      text: entry.text,
      x,
      y,
      baselineY,
      width: measuredWidth,
      height: lineHeight,
      direction: entry.dir,
      revealProgress,
      clipRect: {
        x: clipX,
        y: y - padTop,
        width: clipWidth,
        height: clipHeight,
      },
    };
  });

  return {
    direction: baseDirection,
    lines,
    totalWidth: Math.min(safeMaxWidth, maxMeasuredWidth),
    totalHeight: lineCount * lineHeight,
  };
}

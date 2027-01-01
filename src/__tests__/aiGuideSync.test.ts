import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

import { evalSceneAt, getDocumentDuration } from '../core/evaluate';
import { checkSceneLayout } from '../core/layoutChecker';
import { validateSceneDocument } from '../core/schema';
import { parseDsl } from '../dsl';

const BLOCKING_LAYOUT_CODES = new Set([
  'LAYOUT_OFFSCREEN_CLIP',
  'LAYOUT_CAPTION_OVERLAP',
  'LAYOUT_STACK_OVERFLOW',
]);

function extractDslBlocks(markdown: string): string[] {
  const lines = markdown.replace(/\r\n?/g, '\n').split('\n');
  const blocks: string[] = [];
  let inDslBlock = false;
  let fenceLen = 3;
  let current: string[] = [];

  for (const line of lines) {
    const trimmed = line.trim();
    if (!inDslBlock) {
      const openMatch = trimmed.match(/^(`{3,})dsl\s*$/i);
      if (openMatch) {
        inDslBlock = true;
        fenceLen = openMatch[1].length;
        current = [];
      }
      continue;
    }

    const closeRe = new RegExp(`^\`{${fenceLen},}\\s*$`);
    if (closeRe.test(trimmed)) {
      blocks.push(current.join('\n').trim());
      inDslBlock = false;
      current = [];
    } else {
      current.push(line);
    }
  }

  return blocks;
}

describe('AI Guide CI Spec-Sync (src/docs/2d-forge-ai-guide.md)', () => {
  const guidePath = resolve(process.cwd(), 'src/docs/2d-forge-ai-guide.md');
  const markdown = readFileSync(guidePath, 'utf8');
  const blocks = extractDslBlocks(markdown);

  it('contains at least 4 fenced ```dsl example scripts', () => {
    expect(blocks.length).toBeGreaterThanOrEqual(4);
  });

  it('parses, validates, passes layout safety checks, and evaluates cleanly for every example', () => {
    blocks.forEach((script, idx) => {
      const parsed = parseDsl(script);
      expect(parsed.errors, `Example #${idx + 1} parse errors`).toEqual([]);
      expect(parsed.schemaErrors, `Example #${idx + 1} schema errors`).toEqual([]);
      expect(parsed.ok, `Example #${idx + 1} parseDsl ok`).toBe(true);
      expect(parsed.doc).toBeDefined();

      const doc = parsed.doc!;
      const validation = validateSceneDocument(doc);
      expect(validation.ok, `Example #${idx + 1} validateSceneDocument`).toBe(true);

      const layoutDiags = checkSceneLayout(doc);
      const blocking = layoutDiags.filter(
        (d) => d.severity === 'error' && BLOCKING_LAYOUT_CODES.has(d.code),
      );
      expect(blocking, `Example #${idx + 1} blocking layout diagnostics`).toEqual([]);

      const duration = getDocumentDuration(doc);
      expect(duration).toBeGreaterThan(0);

      for (const sampleTime of [0, duration / 2, Math.max(0, duration - 0.05)]) {
        const frame = evalSceneAt(doc, sampleTime);
        expect(frame.width).toBe(doc.width);
        expect(frame.height).toBe(doc.height);
        expect(frame.layers.length).toBeGreaterThan(0);
      }
    });
  });
});

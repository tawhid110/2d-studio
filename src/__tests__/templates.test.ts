import { describe, expect, it } from 'vitest';

import { evalSceneAt, getDocumentDuration } from '../core/evaluate';
import { checkSceneLayout } from '../core/layoutChecker';
import { SCENE_SCHEMA_VERSION, validateSceneDocument, type AspectPreset } from '../core/schema';
import { parseDsl } from '../dsl';
import { STARTER_TEMPLATES } from '../features/templates';

describe('Built-in DSL Starter Templates (4 templates x 9:16 & 16:9)', () => {
  it('exposes exactly 4 distinct multi-scene starter templates', () => {
    expect(STARTER_TEMPLATES).toHaveLength(4);
    const ids = new Set(STARTER_TEMPLATES.map((t) => t.id));
    expect(ids.size).toBe(4);
    const themes = new Set(STARTER_TEMPLATES.map((t) => t.theme));
    expect(themes).toEqual(
      new Set(['terminal_dark', 'paper_editorial', 'manga_ink', 'warm_sunset']),
    );
  });

  const aspects: AspectPreset[] = ['9:16', '16:9'];

  for (const template of STARTER_TEMPLATES) {
    for (const aspect of aspects) {
      it(`parses, validates, checks layout, and evaluates deterministically: ${template.name} (${aspect})`, () => {
        const dsl = template.buildDsl(aspect);
        const parsed = parseDsl(dsl);

        expect(parsed.errors).toEqual([]);
        expect(parsed.schemaErrors).toEqual([]);
        expect(parsed.ok).toBe(true);
        expect(parsed.doc).toBeDefined();

        const doc = parsed.doc!;
        expect(doc.schemaVersion).toBe(SCENE_SCHEMA_VERSION);
        expect(doc.scenes?.length).toBeGreaterThanOrEqual(2);
        expect(validateSceneDocument(doc).ok).toBe(true);

        // Zero blocking layout errors
        const diagnostics = checkSceneLayout(doc);
        const blockingErrors = diagnostics.filter((d) => d.severity === 'error');
        expect(blockingErrors).toEqual([]);

        // Deterministic evaluation at multiple timestamps across scenes
        const duration = getDocumentDuration(doc);
        expect(duration).toBeGreaterThan(5);
        for (const frac of [0.05, 0.35, 0.65, 0.92]) {
          const t = Number((duration * frac).toFixed(3));
          const frameA = evalSceneAt(doc, t);
          const frameB = evalSceneAt(doc, t);
          expect(frameA).toEqual(frameB);
          expect(frameA.layers.length).toBeGreaterThan(0);
        }
      });
    }
  }
});

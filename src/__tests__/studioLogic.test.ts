import { describe, expect, it } from 'vitest';

import { SCENE_SCHEMA_VERSION } from '../core/schema';
import {
  applyAspectToDoc,
  buildStudioErrorReport,
  detectInputFormat,
  inferAspectFromDoc,
  parseStudioScript,
} from '../features/studio';

const SAMPLE_DSL = `
VIDEO 1080x1920 "Quick Reel" fps=30 theme=terminal_dark seed=42
SCENE "s1" duration=2.5 theme=terminal_dark backdrop=dot_matrix header="HELLO" caption="Clean v1 engine"
  SFX t=0.1 kind=ding volume=0.4 pitch=880
  TEXT "Pure 2D" x=0.5 y=0.5 fontSize=0.06 color="#FFFFFF"
`;

describe('studio paste-first script logic', () => {
  it('auto-detects and parses valid DSL scripts including markdown fences', () => {
    const fenced = '```dsl\n' + SAMPLE_DSL + '\n```';
    expect(detectInputFormat(fenced)).toBe('dsl');
    const result = parseStudioScript(fenced);
    expect(result.ok).toBe(true);
    expect(result.format).toBe('dsl');
    expect(result.doc?.schemaVersion).toBe(SCENE_SCHEMA_VERSION);
    expect(result.doc?.width).toBe(1080);
    expect(result.doc?.height).toBe(1920);
  });

  it('auto-detects and parses valid SceneDocument v1 JSON (plain and fenced)', () => {
    const parsedDsl = parseStudioScript(SAMPLE_DSL);
    expect(parsedDsl.ok && parsedDsl.doc).toBeTruthy();

    const jsonText = '```json\n' + JSON.stringify(parsedDsl.doc, null, 2) + '\n```';
    expect(detectInputFormat(jsonText)).toBe('json');
    const res = parseStudioScript(jsonText);
    expect(res.ok).toBe(true);
    expect(res.format).toBe('json');
    expect(res.doc?.title).toBe('Quick Reel');
  });

  it('surfaces JSON syntax errors, schema validation errors, and DSL line errors cleanly', () => {
    const badJson = parseStudioScript('{ "schemaVersion": 1, broken }');
    expect(badJson.ok).toBe(false);
    expect(badJson.format).toBe('json');
    expect(badJson.parseError).toBeTruthy();

    const badSchema = parseStudioScript('{"schemaVersion": 2, "id": "bad"}');
    expect(badSchema.ok).toBe(false);
    expect(badSchema.format).toBe('json');
    expect(badSchema.schemaErrors.length).toBeGreaterThan(0);

    const badDsl = parseStudioScript('VIDEO 1080x1920 "Bad"\nSCENE "s1" duration=2\n  TEXT "Hi" x=500 y=0.5');
    expect(badDsl.ok).toBe(false);
    expect(badDsl.format).toBe('dsl');
    expect(badDsl.dslErrors.length).toBeGreaterThan(0);

    const report = buildStudioErrorReport({
      format: badDsl.format,
      source: 'TEXT "Hi" x=500 y=0.5',
      dslErrors: badDsl.dslErrors,
    });
    expect(report).toContain('0..1');
  });

  it('switches document aspect cleanly between 9:16 and 16:9', () => {
    const parsed = parseStudioScript(SAMPLE_DSL);
    expect(parsed.doc).toBeDefined();
    expect(inferAspectFromDoc(parsed.doc!)).toBe('9:16');

    const landscape = applyAspectToDoc(parsed.doc!, '16:9');
    expect(landscape.width).toBe(1920);
    expect(landscape.height).toBe(1080);
    expect(inferAspectFromDoc(landscape)).toBe('16:9');
  });
});

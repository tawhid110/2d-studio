import {
  DIAGNOSTIC_CODES,
  createDiagnostic,
  validationErrorToDiagnostic,
  type ForgeDiagnostic,
} from '../../core/diagnostics';
import type { LayoutDiagnostic } from '../../core/layoutChecker';
import {
  validateSceneDocument,
  type AspectPreset,
  type SceneDocument,
  type ValidationError,
} from '../../core/schema';
import { buildAiFixReport, parseDsl, type DslError } from '../../dsl';
import { BRAND } from '../../shared';

export type StudioInputFormat = 'json' | 'dsl';

export interface StudioParseResult {
  ok: boolean;
  format: StudioInputFormat;
  doc?: SceneDocument;
  parseError: string | null;
  dslErrors: DslError[];
  schemaErrors: ValidationError[];
  diagnostics: ForgeDiagnostic[];
}

function stripOuterJsonFence(raw: string): string {
  const trimmed = raw.trim();
  const match = trimmed.match(/^(?:`{3,}|~{3,})(?:json)?\s*\n([\s\S]*?)\n(?:`{3,}|~{3,})\s*$/i);
  return match ? match[1].trim() : trimmed;
}

export function detectInputFormat(raw: string): StudioInputFormat {
  const unwrapped = stripOuterJsonFence(raw);
  if (unwrapped.startsWith('{') || unwrapped.startsWith('[')) {
    return 'json';
  }
  return 'dsl';
}

export function parseStudioScript(raw: string): StudioParseResult {
  const trimmed = raw.trim();
  if (!trimmed) {
    const emptyMsg = `Paste a ${BRAND.name} JSON or DSL script to preview.`;
    return {
      ok: false,
      format: 'dsl',
      parseError: emptyMsg,
      dslErrors: [],
      schemaErrors: [],
      diagnostics: [
        createDiagnostic({
          stage: 'PARSE',
          severity: 'error',
          code: DIAGNOSTIC_CODES.PARSE_EMPTY_INPUT,
          message: emptyMsg,
        }),
      ],
    };
  }

  const format = detectInputFormat(trimmed);

  if (format === 'json') {
    const jsonSource = stripOuterJsonFence(trimmed);
    let parsed: unknown;
    try {
      parsed = JSON.parse(jsonSource);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Invalid JSON syntax';
      return {
        ok: false,
        format: 'json',
        parseError: msg,
        dslErrors: [],
        schemaErrors: [],
        diagnostics: [
          createDiagnostic({
            stage: 'PARSE',
            severity: 'error',
            code: DIAGNOSTIC_CODES.PARSE_JSON_SYNTAX,
            message: msg,
          }),
        ],
      };
    }

    const validation = validateSceneDocument(parsed);
    if (!validation.ok) {
      return {
        ok: false,
        format: 'json',
        parseError: null,
        dslErrors: [],
        schemaErrors: validation.errors,
        diagnostics: validation.errors.map(validationErrorToDiagnostic),
      };
    }

    return {
      ok: true,
      format: 'json',
      doc: validation.value,
      parseError: null,
      dslErrors: [],
      schemaErrors: [],
      diagnostics: [],
    };
  }

  const dslResult = parseDsl(trimmed);
  if (!dslResult.ok || !dslResult.doc) {
    const diagnostics: ForgeDiagnostic[] = [
      ...dslResult.errors.map((err) =>
        createDiagnostic({
          stage: 'PARSE',
          severity: 'error',
          code: err.code || DIAGNOSTIC_CODES.PARSE_DSL_ERROR,
          path: `line ${err.line}`,
          message: err.message,
          fixHint: err.hint,
        }),
      ),
      ...dslResult.schemaErrors.map(validationErrorToDiagnostic),
    ];
    return {
      ok: false,
      format: 'dsl',
      parseError: null,
      dslErrors: dslResult.errors,
      schemaErrors: dslResult.schemaErrors,
      diagnostics,
    };
  }

  return {
    ok: true,
    format: 'dsl',
    doc: dslResult.doc,
    parseError: null,
    dslErrors: [],
    schemaErrors: [],
    diagnostics: [],
  };
}

export function applyAspectToDoc(doc: SceneDocument, aspect: AspectPreset): SceneDocument {
  const width = aspect === '16:9' ? 1920 : 1080;
  const height = aspect === '16:9' ? 1080 : 1920;
  if (doc.width === width && doc.height === height) return doc;
  return {
    ...doc,
    width,
    height,
  };
}

export function inferAspectFromDoc(doc: SceneDocument): AspectPreset {
  return doc.width > doc.height ? '16:9' : '9:16';
}

export function buildStudioErrorReport(input: {
  format: StudioInputFormat;
  source: string;
  parseError?: string | null;
  dslErrors?: DslError[];
  schemaErrors?: ValidationError[];
  layoutDiagnostics?: LayoutDiagnostic[];
}): string {
  const combinedDslErrors: DslError[] = input.parseError
    ? [{ line: 1, code: 'PARSE_ERROR', message: input.parseError }, ...(input.dslErrors ?? [])]
    : [...(input.dslErrors ?? [])];

  return buildAiFixReport({
    mode: input.format,
    source: input.source,
    dslErrors: combinedDslErrors,
    schemaErrors: input.schemaErrors ?? [],
    layoutDiagnostics: input.layoutDiagnostics ?? [],
  });
}

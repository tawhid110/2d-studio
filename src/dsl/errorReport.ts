import type { LayoutDiagnostic } from '../core/layoutChecker';
import type { ValidationError } from '../core/schema';
import type { DslError } from './types';

export interface AiFixReportInput {
  mode: 'dsl' | 'json';
  source?: string;
  dslErrors?: readonly DslError[];
  schemaErrors?: readonly ValidationError[];
  layoutDiagnostics?: readonly LayoutDiagnostic[];
}

/**
 * Formats DSL parse errors, SceneDocument schema errors, and layout diagnostics
 * into a single copy-ready prompt block for pasting back into any AI assistant.
 */
export function buildAiFixReport(input: AiFixReportInput): string {
  const dslErrors = input.dslErrors ?? [];
  const schemaErrors = input.schemaErrors ?? [];
  const layoutDiagnostics = input.layoutDiagnostics ?? [];

  const totalIssues = dslErrors.length + schemaErrors.length + layoutDiagnostics.length;
  if (totalIssues === 0) {
    return 'No DSL, schema, or layout issues detected. SceneDocument IR v1 is clean.';
  }

  const unitRule =
    input.mode === 'json'
      ? 'Rules: Keep schemaVersion=1. Unit contract (SceneDocument JSON): top-level transform.x/y (plus legacy shape/text/plane25d/solid25d/splitCompare/callout/fx coords & sizes) are raw px (0..width, 0..height); mockup/code_block/speech_bubble/gauge width & height are normalized 0..1 (while their top-level transform.x/y are px); group/stack x/y/width/height and children inside group/stack are normalized 0..1.'
      : 'Rules: Keep schemaVersion=1. In DSL source, x/y/w/h/r/fontSize attributes use normalized 0..1 stage fractions (the DSL compiler converts top-level transform.x/y and legacy dims to px in SceneDocument IR v1; note that layout diagnostics report evaluated SceneDocument units).';

  const lines: string[] = [
    `Fix the following 2D Forge (${input.mode.toUpperCase()}, SceneDocument IR v1) issues.`,
    unitRule,
    '',
  ];

  if (dslErrors.length > 0) {
    lines.push(`## DSL Parse Errors (${dslErrors.length})`);
    for (const err of dslErrors) {
      const hintPart = err.hint ? ` Hint: ${err.hint}` : '';
      lines.push(`- [PARSE:${err.code}] Line ${err.line}: ${err.message}.${hintPart}`);
    }
    lines.push('');
  }

  if (schemaErrors.length > 0) {
    lines.push(`## Schema Validation Errors (${schemaErrors.length})`);
    for (const err of schemaErrors) {
      lines.push(`- [SCHEMA:SCHEMA_VALIDATION_FAILED] ${err.path}: ${err.message}`);
    }
    lines.push('');
  }

  if (layoutDiagnostics.length > 0) {
    lines.push(`## Layout Diagnostics (${layoutDiagnostics.length})`);
    for (const diag of layoutDiagnostics) {
      lines.push(`- [${diag.stage}:${diag.code}] [${diag.severity.toUpperCase()}] ${diag.message}`);
    }
    lines.push('');
  }

  if (input.source && input.source.trim().length > 0) {
    const trimmed = input.source.trim();
    const snippet = trimmed.length > 4000 ? `${trimmed.slice(0, 4000)}\n... (truncated)` : trimmed;
    lines.push(`## Current ${input.mode.toUpperCase()} Source`);
    lines.push(`\`\`\`${input.mode}`);
    lines.push(snippet);
    lines.push('```');
  }

  return lines.join('\n').trim();
}

import { checkSceneLayout } from '../../core/layoutChecker';
import type { AspectPreset, SceneDocument } from '../../core/schema';
import { buildStudioErrorReport, parseStudioScript } from '../studio';
import {
  requestFixDsl,
  requestGenerateDsl,
  type AiQuotaInfo,
} from './api';

const BLOCKING_LAYOUT_CODES = new Set([
  'LAYOUT_OFFSCREEN_CLIP',
  'LAYOUT_CAPTION_OVERLAP',
  'LAYOUT_STACK_OVERFLOW',
]);

export interface CopilotGenerateOutcome {
  ok: boolean;
  dsl: string;
  doc?: SceneDocument;
  autoHealed: boolean;
  cached?: boolean;
  quota?: AiQuotaInfo;
  statusNote: string;
  error?: string;
}

function summarizeIssues(source: string): {
  doc?: SceneDocument;
  parseIssueSummary: string | null;
  layoutIssueSummary: string | null;
} {
  const parsed = parseStudioScript(source);
  if (!parsed.ok || !parsed.doc) {
    return {
      parseIssueSummary: buildStudioErrorReport({
        format: parsed.format,
        source,
        parseError: parsed.parseError,
        dslErrors: parsed.dslErrors,
        schemaErrors: parsed.schemaErrors,
      }),
      layoutIssueSummary: null,
    };
  }

  const diags = checkSceneLayout(parsed.doc);
  const blocking = diags.filter(
    (d) => d.severity === 'error' && BLOCKING_LAYOUT_CODES.has(d.code),
  );
  if (blocking.length === 0) {
    return { doc: parsed.doc, parseIssueSummary: null, layoutIssueSummary: null };
  }

  const summary = blocking
    .map((d) => `[${d.code}] (${d.sceneId ?? 'scene'} / ${d.nodeId ?? 'layer'}): ${d.message}`)
    .join('\n');
  return { doc: parsed.doc, parseIssueSummary: null, layoutIssueSummary: summary };
}

/**
 * Generates DSL from a user prompt. To conserve free-tier AI quota, only triggers
 * a single automatic repair call if the output fails to parse; layout hints remain
 * surfaced in the editor so the user can choose whether to spend an Auto-Fix call.
 */
export async function generateAndHealDsl(params: {
  prompt: string;
  aspect: AspectPreset;
  currentDsl?: string;
}): Promise<CopilotGenerateOutcome> {
  const initial = await requestGenerateDsl(params);
  let candidate = initial.dsl;
  let latestQuota = initial.quota;
  let check = summarizeIssues(candidate);
  let autoHealed = false;

  if (check.parseIssueSummary) {
    try {
      const repaired = await requestFixDsl({
        dsl: candidate,
        diagnostics: check.parseIssueSummary,
      });
      latestQuota = repaired.quota ?? latestQuota;
      const recheck = summarizeIssues(repaired.dsl);
      if (recheck.doc) {
        candidate = repaired.dsl;
        check = recheck;
        autoHealed = true;
      }
    } catch (err) {
      console.warn('[copilot:generateAndHealDsl] Auto-heal pass skipped:', err);
    }
  }

  if (!check.doc) {
    return {
      ok: false,
      dsl: candidate,
      autoHealed,
      cached: initial.cached,
      quota: latestQuota,
      statusNote: 'Generated DSL has syntax issues — opened in editor for review.',
      error: check.parseIssueSummary ?? 'Could not validate generated script.',
    };
  }

  const note = initial.cached
    ? 'Loaded instant cached result (0 daily uses spent).'
    : autoHealed
      ? 'Generated and auto-repaired syntax.'
      : check.layoutIssueSummary
        ? 'Generated animation (check layout hints in Studio).'
        : 'Generated and verified layout safety.';

  return {
    ok: true,
    dsl: candidate,
    doc: check.doc,
    autoHealed,
    cached: initial.cached,
    quota: latestQuota,
    statusNote: note,
  };
}

export async function repairDslWithAi(
  source: string,
  explicitDiagnostics?: string,
): Promise<CopilotGenerateOutcome> {
  const checkBefore = summarizeIssues(source);
  const diagnostics =
    explicitDiagnostics ||
    checkBefore.parseIssueSummary ||
    checkBefore.layoutIssueSummary ||
    'Improve visual spacing and fix any syntax warnings.';
  const repaired = await requestFixDsl({ dsl: source, diagnostics });
  const checkAfter = summarizeIssues(repaired.dsl);

  return {
    ok: Boolean(checkAfter.doc),
    dsl: repaired.dsl,
    doc: checkAfter.doc,
    autoHealed: true,
    cached: repaired.cached,
    quota: repaired.quota,
    statusNote: repaired.cached
      ? 'Applied cached repair (0 daily uses spent).'
      : checkAfter.doc
        ? 'Repaired script and verified layout.'
        : 'Applied AI fixes — check remaining hints in the editor.',
    error: checkAfter.doc ? undefined : checkAfter.parseIssueSummary ?? undefined,
  };
}

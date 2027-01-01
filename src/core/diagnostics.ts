/**
 * Stage-tagged structured diagnostics contract & pure EvaluatedFrame inspector.
 * Zero React, window, document, or AudioContext imports.
 */

import type { EvaluatedBounds, EvaluatedFrame, EvaluatedLayer } from './evaluate';
import { projectConvexSolid } from './projector25d';
import type { ValidationError } from './schema';

export type DiagnosticStage = 'PARSE' | 'SCHEMA' | 'LAYOUT' | 'AUDIO' | 'EXPORT';
export type DiagnosticSeverity = 'error' | 'warning';

export interface ForgeDiagnostic {
  stage: DiagnosticStage;
  severity: DiagnosticSeverity;
  code: string;
  path?: string;
  message: string;
  fixHint?: string;
}

export const DIAGNOSTIC_CODES = {
  // PARSE stage
  PARSE_EMPTY_INPUT: 'PARSE_EMPTY_INPUT',
  PARSE_JSON_SYNTAX: 'PARSE_JSON_SYNTAX',
  PARSE_DSL_ERROR: 'PARSE_DSL_ERROR',
  PARSE_CLIPBOARD_READ_FAILED: 'PARSE_CLIPBOARD_READ_FAILED',
  PARSE_CLIPBOARD_WRITE_FAILED: 'PARSE_CLIPBOARD_WRITE_FAILED',

  // SCHEMA stage
  SCHEMA_VALIDATION_FAILED: 'SCHEMA_VALIDATION_FAILED',
  SCHEMA_MISSING_ASSET: 'SCHEMA_MISSING_ASSET',

  // LAYOUT stage
  LAYOUT_CAPTION_OVERLAP: 'LAYOUT_CAPTION_OVERLAP',
  LAYOUT_HEADER_OVERLAP: 'LAYOUT_HEADER_OVERLAP',
  LAYOUT_OFFSCREEN_CLIP: 'LAYOUT_OFFSCREEN_CLIP',
  LAYOUT_STACK_OVERFLOW: 'LAYOUT_STACK_OVERFLOW',
  LAYOUT_SIBLING_OVERLAP: 'LAYOUT_SIBLING_OVERLAP',
  LAYOUT_3D_PROXIMITY: 'LAYOUT_3D_PROXIMITY',
  LAYOUT_MISSING_ASSET: 'LAYOUT_MISSING_ASSET',
  LAYOUT_CLIPBOARD_WRITE_FAILED: 'LAYOUT_CLIPBOARD_WRITE_FAILED',

  // AUDIO stage
  AUDIO_UNAVAILABLE: 'AUDIO_UNAVAILABLE',
  AUDIO_CONTEXT_UNLOCK_FAILED: 'AUDIO_CONTEXT_UNLOCK_FAILED',
  AUDIO_MUTE_FAILED: 'AUDIO_MUTE_FAILED',
  AUDIO_VOICE_STOP_FAILED: 'AUDIO_VOICE_STOP_FAILED',

  // EXPORT stage
  EXPORT_WEBCODECS_UNAVAILABLE: 'EXPORT_WEBCODECS_UNAVAILABLE',
  EXPORT_OFFSCREEN_UNAVAILABLE: 'EXPORT_OFFSCREEN_UNAVAILABLE',
  EXPORT_NO_ENCODER: 'EXPORT_NO_ENCODER',
  EXPORT_CANVAS_CONTEXT_FAILED: 'EXPORT_CANVAS_CONTEXT_FAILED',
  EXPORT_WORKER_INIT_FAILED: 'EXPORT_WORKER_INIT_FAILED',
  EXPORT_OPFS_FALLBACK: 'EXPORT_OPFS_FALLBACK',
  EXPORT_OPFS_READ_FAILED: 'EXPORT_OPFS_READ_FAILED',
  EXPORT_OPFS_CLEANUP_FAILED: 'EXPORT_OPFS_CLEANUP_FAILED',
  EXPORT_WAKELOCK_FAILED: 'EXPORT_WAKELOCK_FAILED',
  EXPORT_WAKELOCK_RELEASE_FAILED: 'EXPORT_WAKELOCK_RELEASE_FAILED',
  EXPORT_EMPTY_PAYLOAD: 'EXPORT_EMPTY_PAYLOAD',
  EXPORT_CANCELED: 'EXPORT_CANCELED',
  EXPORT_CANCEL_CLEANUP_FAILED: 'EXPORT_CANCEL_CLEANUP_FAILED',
  EXPORT_RUNTIME_FAILED: 'EXPORT_RUNTIME_FAILED',
} as const;

export type DiagnosticCode = (typeof DIAGNOSTIC_CODES)[keyof typeof DIAGNOSTIC_CODES];

export function createDiagnostic(input: ForgeDiagnostic): ForgeDiagnostic {
  return {
    stage: input.stage,
    severity: input.severity,
    code: input.code,
    ...(input.path !== undefined ? { path: input.path } : {}),
    message: input.message,
    ...(input.fixHint !== undefined ? { fixHint: input.fixHint } : {}),
  };
}

export function formatDiagnostic(diagnostic: ForgeDiagnostic): string {
  const pathPart = diagnostic.path ? ` (${diagnostic.path})` : '';
  const fixPart = diagnostic.fixHint ? ` Fix: ${diagnostic.fixHint}` : '';
  return `[${diagnostic.stage}:${diagnostic.code}]${pathPart} ${diagnostic.message}${fixPart}`;
}

export function errorToDiagnostic(
  stage: DiagnosticStage,
  code: string,
  err: unknown,
  options?: {
    severity?: DiagnosticSeverity;
    path?: string;
    fixHint?: string;
    prefix?: string;
  },
): ForgeDiagnostic {
  const rawMessage = err instanceof Error ? err.message : String(err);
  const message = options?.prefix ? `${options.prefix}: ${rawMessage}` : rawMessage;
  return createDiagnostic({
    stage,
    severity: options?.severity ?? 'error',
    code,
    path: options?.path,
    message,
    fixHint: options?.fixHint,
  });
}

export function validationErrorToDiagnostic(err: ValidationError): ForgeDiagnostic {
  return createDiagnostic({
    stage: 'SCHEMA',
    severity: 'error',
    code: DIAGNOSTIC_CODES.SCHEMA_VALIDATION_FAILED,
    path: err.path,
    message: err.message,
  });
}

export interface InspectedLayerSummary {
  id: string;
  type: EvaluatedLayer['type'];
  parentId: string | null;
  zIndex: number;
  opacity: number;
  /** Normalized 0..1 stage bounds */
  bounds: EvaluatedBounds | null;
  /** Virtual stage pixel bounds (0..width, 0..height) */
  pixelBounds: EvaluatedBounds | null;
  /** Center point in virtual stage pixels */
  centerPx: { x: number; y: number } | null;
  /** True if clipped by self or an ancestor group/stack */
  clipped: boolean;
  /** True when non-background bounds extend outside [0..1] stage area */
  offscreen: boolean;
  /** Percentage (0..100) of layer area outside the stage */
  offscreenPercent: number;
  /** Active projected 3D face count for solid25d / plane25d (0 for 2D layers) */
  faceCount3D: number;
}

export interface FrameInspectionSummary {
  sceneId: string;
  time: number;
  frameIndex: number;
  width: number;
  height: number;
  activeLayerCount: number;
  offscreenLayerIds: string[];
  active3DFaceCount: number;
  layers: InspectedLayerSummary[];
}

function countEvaluatedLayer3DFaces(layer: EvaluatedLayer): number {
  if (layer.type === 'solid25d') {
    return projectConvexSolid({
      solid: layer.solid,
      size: layer.size,
      heightRatio: layer.heightRatio,
      rotX: layer.rotX,
      rotY: layer.rotY,
      rotZ: layer.rotZ,
      focalLength: layer.focalLength,
      lightDir: layer.lightDir,
    }).faces.length;
  }
  if (layer.type === 'plane25d') {
    const divisions = Math.min(20, layer.gridDivisions);
    return divisions * divisions * 2;
  }
  return 0;
}

function computeOffscreenPercent(bounds: EvaluatedBounds): number {
  const area = Math.max(1e-9, bounds.width * bounds.height);
  const insideW = Math.max(0, Math.min(bounds.x + bounds.width, 1) - Math.max(bounds.x, 0));
  const insideH = Math.max(0, Math.min(bounds.y + bounds.height, 1) - Math.max(bounds.y, 0));
  const outside = Math.max(0, area - insideW * insideH);
  return Number(Math.min(100, (outside / area) * 100).toFixed(1));
}

/**
 * Pure fault-finding inspector for an EvaluatedFrame at timestamp t.
 * Summarizes all active layers (flattening nested groups/stacks), evaluated bounds,
 * opacity, clipped/offscreen flags, and active projected 3D face counts.
 */
export function inspectEvaluatedFrame(frame: EvaluatedFrame): FrameInspectionSummary {
  const summaries: InspectedLayerSummary[] = [];
  const offscreenLayerIds: string[] = [];
  let active3DFaceCount = 0;

  const visit = (
    layers: readonly EvaluatedLayer[],
    parentId: string | null,
    ancestorClipped: boolean,
  ) => {
    for (const layer of layers) {
      const bounds = layer.bounds
        ? {
            x: Number(layer.bounds.x.toFixed(4)),
            y: Number(layer.bounds.y.toFixed(4)),
            width: Number(layer.bounds.width.toFixed(4)),
            height: Number(layer.bounds.height.toFixed(4)),
          }
        : null;

      const pixelBounds = bounds
        ? {
            x: Number((bounds.x * frame.width).toFixed(1)),
            y: Number((bounds.y * frame.height).toFixed(1)),
            width: Number((bounds.width * frame.width).toFixed(1)),
            height: Number((bounds.height * frame.height).toFixed(1)),
          }
        : null;

      const centerPx = pixelBounds
        ? {
            x: Number((pixelBounds.x + pixelBounds.width * 0.5).toFixed(1)),
            y: Number((pixelBounds.y + pixelBounds.height * 0.5).toFixed(1)),
          }
        : null;

      const selfClipped = (layer.type === 'group' || layer.type === 'stack') && Boolean(layer.clip);
      const clipped = ancestorClipped || selfClipped;
      const offscreenPercent =
        bounds && layer.type !== 'background' ? computeOffscreenPercent(bounds) : 0;
      const offscreen = offscreenPercent > 0.05;
      const faceCount3D = countEvaluatedLayer3DFaces(layer);
      active3DFaceCount += faceCount3D;

      if (offscreen && !clipped) {
        offscreenLayerIds.push(layer.id);
      }

      summaries.push({
        id: layer.id,
        type: layer.type,
        parentId,
        zIndex: layer.zIndex,
        opacity: Number(layer.transform.opacity.toFixed(3)),
        bounds,
        pixelBounds,
        centerPx,
        clipped,
        offscreen,
        offscreenPercent,
        faceCount3D,
      });

      if (layer.type === 'group' || layer.type === 'stack') {
        visit(layer.children, layer.id, clipped);
      }
    }
  };

  visit(frame.layers, null, false);

  return {
    sceneId: frame.sceneId,
    time: frame.time,
    frameIndex: frame.frameIndex,
    width: frame.width,
    height: frame.height,
    activeLayerCount: summaries.length,
    offscreenLayerIds,
    active3DFaceCount,
    layers: summaries,
  };
}

import type { AnimatableNumber, Keyframe, TransformSpec } from '../core/schema';
import {
  DSL_ENTER_PRESETS,
  DSL_EXIT_PRESETS,
  type DslEnterPreset,
  type DslError,
  type DslExitPreset,
} from './types';
import { parseEnumValue, parseFiniteNum, pickAttr } from './valueParsers';

export interface MotionPresetContext {
  stageWidth: number;
  stageHeight: number;
  inContainer: boolean;
  errors: DslError[];
}

function baseNumeric(val: AnimatableNumber | undefined, fallback: number): number {
  if (typeof val === 'number') return val;
  if (Array.isArray(val)) return val.length > 0 ? val[0].value : fallback;
  if (val && typeof val === 'object') {
    if (val.kind === 'wave') return val.base;
    if (val.kind === 'spring') return val.to;
  }
  return fallback;
}

function makeOpacityTrack(
  start: number,
  end: number,
  baseOpacity: number,
  enter: DslEnterPreset | undefined,
  exit: DslExitPreset | undefined,
  enterDur: number,
  exitDur: number,
): Keyframe[] | undefined {
  const needsEnter = enter !== undefined;
  const needsExit = exit !== undefined;
  if (!needsEnter && !needsExit) return undefined;

  const kfs: Keyframe[] = [];
  const tEnterEnd = Math.min(end, start + enterDur);
  const tExitStart = Math.max(tEnterEnd, end - exitDur);

  if (needsEnter) {
    kfs.push({ t: start, value: 0, easing: 'easeOutQuad' });
    kfs.push({ t: tEnterEnd, value: baseOpacity });
  } else {
    kfs.push({ t: start, value: baseOpacity });
  }

  if (needsExit && end > start + 0.05) {
    if (tExitStart > kfs[kfs.length - 1].t + 0.001) {
      kfs.push({ t: tExitStart, value: baseOpacity, easing: 'easeInQuad' });
    } else {
      kfs[kfs.length - 1].easing = 'easeInQuad';
    }
    kfs.push({ t: end, value: 0 });
  }

  return kfs;
}

function makeScaleTrack(
  start: number,
  end: number,
  baseScale: number,
  enter: DslEnterPreset | undefined,
  exit: DslExitPreset | undefined,
  enterDur: number,
  exitDur: number,
): Keyframe[] | undefined {
  const enterScale = enter === 'pop' ? 0.55 : enter === 'zoom' ? 1.35 : undefined;
  const exitScale = exit === 'pop' ? 0.72 : undefined;
  if (enterScale === undefined && exitScale === undefined) return undefined;

  const kfs: Keyframe[] = [];
  const tEnterEnd = Math.min(end, start + enterDur);
  const tExitStart = Math.max(tEnterEnd, end - exitDur);

  if (enterScale !== undefined) {
    kfs.push({
      t: start,
      value: baseScale * enterScale,
      easing: enter === 'pop' ? 'easeOutBack' : 'easeOutQuart',
    });
    kfs.push({ t: tEnterEnd, value: baseScale });
  } else {
    kfs.push({ t: start, value: baseScale });
  }

  if (exitScale !== undefined && end > start + 0.05) {
    if (tExitStart > kfs[kfs.length - 1].t + 0.001) {
      kfs.push({ t: tExitStart, value: baseScale, easing: 'easeInQuad' });
    } else {
      kfs[kfs.length - 1].easing = 'easeInQuad';
    }
    kfs.push({ t: end, value: baseScale * exitScale });
  }

  return kfs;
}

function makeOffsetTrack(
  start: number,
  end: number,
  basePos: number,
  enterDelta: number,
  exitDelta: number,
  enterDur: number,
  exitDur: number,
): Keyframe[] | undefined {
  if (enterDelta === 0 && exitDelta === 0) return undefined;

  const kfs: Keyframe[] = [];
  const tEnterEnd = Math.min(end, start + enterDur);
  const tExitStart = Math.max(tEnterEnd, end - exitDur);

  if (enterDelta !== 0) {
    kfs.push({ t: start, value: basePos + enterDelta, easing: 'easeOutQuart' });
    kfs.push({ t: tEnterEnd, value: basePos });
  } else {
    kfs.push({ t: start, value: basePos });
  }

  if (exitDelta !== 0 && end > start + 0.05) {
    if (tExitStart > kfs[kfs.length - 1].t + 0.001) {
      kfs.push({ t: tExitStart, value: basePos, easing: 'easeInQuad' });
    } else {
      kfs[kfs.length - 1].easing = 'easeInQuad';
    }
    kfs.push({ t: end, value: basePos + exitDelta });
  }

  return kfs;
}

/**
 * Applies optional one-word DSL motion shorthands (`enter=...`, `exit=...`,
 * `enterDur=...`, `exitDur=...`) onto an already-built TransformSpec without
 * overriding explicit multi-keyframe animations authored on those channels.
 */
export function applyMotionPresets(
  transform: TransformSpec,
  attrs: Record<string, string>,
  line: number,
  start: number,
  end: number,
  ctx: MotionPresetContext,
): TransformSpec {
  const enterRaw = pickAttr(attrs, 'enter');
  const exitRaw = pickAttr(attrs, 'exit');
  if (enterRaw === undefined && exitRaw === undefined) return transform;

  const enter = enterRaw !== undefined
    ? parseEnumValue(enterRaw, DSL_ENTER_PRESETS, 'enter preset', line, ctx.errors, 'fade')
    : undefined;
  const exit = exitRaw !== undefined
    ? parseEnumValue(exitRaw, DSL_EXIT_PRESETS, 'exit preset', line, ctx.errors, 'fade')
    : undefined;

  const span = Math.max(0.15, end - start);
  const defaultEnterDur = Math.min(0.4, span * 0.35);
  const defaultExitDur = Math.min(0.32, span * 0.28);
  const enterDur = Math.max(
    0.05,
    Math.min(span, parseFiniteNum(pickAttr(attrs, 'enterdur', 'enterduration'), 'enterDur', line, ctx.errors, defaultEnterDur)),
  );
  const exitDur = Math.max(
    0.05,
    Math.min(span, parseFiniteNum(pickAttr(attrs, 'exitdur', 'exitduration'), 'exitDur', line, ctx.errors, defaultExitDur)),
  );

  const next: TransformSpec = { ...transform };

  // Opacity channel (only when author didn't already supply an animated opacity track)
  if (next.opacity === undefined || typeof next.opacity === 'number') {
    const opacityTrack = makeOpacityTrack(
      start,
      end,
      baseNumeric(next.opacity, 1),
      enter,
      exit,
      enterDur,
      exitDur,
    );
    if (opacityTrack) next.opacity = opacityTrack;
  }

  // Scale channel for pop / zoom
  if (next.scaleX === undefined || typeof next.scaleX === 'number') {
    const scaleXTrack = makeScaleTrack(
      start,
      end,
      baseNumeric(next.scaleX, 1),
      enter,
      exit,
      enterDur,
      exitDur,
    );
    if (scaleXTrack) next.scaleX = scaleXTrack;
  }
  if (next.scaleY === undefined || typeof next.scaleY === 'number') {
    const scaleYTrack = makeScaleTrack(
      start,
      end,
      baseNumeric(next.scaleY, 1),
      enter,
      exit,
      enterDur,
      exitDur,
    );
    if (scaleYTrack) next.scaleY = scaleYTrack;
  }

  // Positional slide offset (8% of axis; normalized in containers, px on stage)
  const slideStepX = ctx.inContainer ? 0.08 : Math.round(ctx.stageWidth * 0.08);
  const slideStepY = ctx.inContainer ? 0.07 : Math.round(ctx.stageHeight * 0.07);

  const enterDx = enter === 'slide_left' ? slideStepX : enter === 'slide_right' ? -slideStepX : 0;
  const enterDy = enter === 'slide_up' ? slideStepY : enter === 'slide_down' ? -slideStepY : 0;
  const exitDy = exit === 'slide_down' ? slideStepY : exit === 'slide_up' ? -slideStepY : 0;

  if (enterDx !== 0 && (next.x === undefined || typeof next.x === 'number')) {
    const xTrack = makeOffsetTrack(start, end, baseNumeric(next.x, 0), enterDx, 0, enterDur, exitDur);
    if (xTrack) next.x = xTrack;
  }
  if ((enterDy !== 0 || exitDy !== 0) && (next.y === undefined || typeof next.y === 'number')) {
    const yTrack = makeOffsetTrack(start, end, baseNumeric(next.y, 0), enterDy, exitDy, enterDur, exitDur);
    if (yTrack) next.y = yTrack;
  }

  return next;
}

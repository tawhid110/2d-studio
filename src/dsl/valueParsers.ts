import type {
  AnimatableNumber,
  EasingName,
  LayerBase,
  LayerStyleProps,
  StudioFontFamily,
} from '../core/schema';
import {
  DSL_EASINGS,
  DSL_FONTS,
  DSL_ROLES,
  type DslError,
} from './types';

export function pickAttr(
  attrs: Record<string, string>,
  ...keys: string[]
): string | undefined {
  for (const key of keys) {
    const val = attrs[key.toLowerCase()];
    if (val !== undefined) return val;
  }
  return undefined;
}

export function parseBool(
  raw: string | undefined,
  prop: string,
  line: number,
  errors: DslError[],
  fallback?: boolean,
): boolean | undefined {
  if (raw === undefined) return fallback;
  const lower = raw.trim().toLowerCase();
  if (lower === 'true' || lower === '1' || lower === 'yes' || lower === 'on') return true;
  if (lower === 'false' || lower === '0' || lower === 'no' || lower === 'off') return false;
  errors.push({
    line,
    code: 'DSL_INVALID_BOOL',
    message: `Invalid boolean for "${prop}": "${raw}"`,
    hint: 'Use true or false.',
  });
  return fallback;
}

export function parseFiniteNum(
  raw: string | undefined,
  prop: string,
  line: number,
  errors: DslError[],
  fallback: number,
): number {
  if (raw === undefined) return fallback;
  const cleaned = raw.trim().replace(/s$/i, '');
  const num = Number(cleaned);
  if (!Number.isFinite(num)) {
    errors.push({
      line,
      code: 'DSL_INVALID_NUMBER',
      message: `Invalid number for "${prop}": "${raw}"`,
      hint: `Provide a finite numeric value for ${prop}.`,
    });
    return fallback;
  }
  return num;
}

export function parseEnumValue<T extends string>(
  raw: string | undefined,
  allowed: readonly T[],
  prop: string,
  line: number,
  errors: DslError[],
  fallback: T,
): T {
  if (raw === undefined) return fallback;
  const trimmed = raw.trim();
  const exact = allowed.find((item) => item === trimmed);
  if (exact) return exact;
  const ci = allowed.find((item) => item.toLowerCase() === trimmed.toLowerCase());
  if (ci) return ci;
  errors.push({
    line,
    code: 'DSL_INVALID_ENUM',
    message: `Unknown ${prop} "${raw}"`,
    hint: `Valid ${prop} values: ${allowed.join(', ')}.`,
  });
  return fallback;
}

export function parseNormalizedCoord(
  raw: string | undefined,
  prop: string,
  line: number,
  errors: DslError[],
  fallback: number,
  inContainer: boolean,
): number {
  if (raw === undefined) return fallback;
  const num = parseFiniteNum(raw, prop, line, errors, fallback);
  const minBound = inContainer ? -1 : -0.5;
  const maxBound = 1.5;
  if (num < minBound || num > maxBound) {
    errors.push({
      line,
      code: 'DSL_OUT_OF_RANGE',
      message: `Spatial prop "${prop}" (${num}) looks outside normalized 0..1 stage fractions`,
      hint: `Use normalized 0..1 coordinates (e.g. ${prop}=0.5 for center), never raw px.`,
    });
    return Math.max(0, Math.min(1, fallback));
  }
  return num;
}

export function parseNormalizedFraction(
  raw: string | undefined,
  prop: string,
  line: number,
  errors: DslError[],
  fallback: number,
  allowZero = false,
): number {
  if (raw === undefined) return fallback;
  const num = parseFiniteNum(raw, prop, line, errors, fallback);
  const tooSmall = allowZero ? num < 0 : num <= 0;
  if (tooSmall || num > 1) {
    errors.push({
      line,
      code: 'DSL_OUT_OF_RANGE',
      message: `Normalized prop "${prop}" (${num}) must be in ${allowZero ? '[0, 1]' : '(0, 1]'}`,
      hint: `Express ${prop} as a normalized 0..1 stage fraction (e.g. ${prop}=${fallback}), never raw px.`,
    });
    return fallback;
  }
  return num;
}

function checkAnimValueRange(
  val: number,
  prop: string,
  line: number,
  errors: DslError[],
  validateRange?: { min: number; max: number; hint: string },
): boolean {
  if (!validateRange) return true;
  if (val < validateRange.min || val > validateRange.max) {
    errors.push({
      line,
      code: 'DSL_OUT_OF_RANGE',
      message: `Value for "${prop}" (${val}) is outside ${validateRange.min}..${validateRange.max}`,
      hint: validateRange.hint,
    });
    return false;
  }
  return true;
}

/**
 * Supports:
 * - Plain number (`0.5`)
 * - Two-point shorthand (`from->to`, `10->95@0.3..2.2:easeOutQuad`)
 * - Spring expression (`spring(0.2->0.8@0.5, 220, 18)` or `spring(0.2, 0.8, 0.5, 220, 18)`)
 * - Ease expression (`ease(0.2->0.8@0..1, easeOutQuart)` or `ease(0.2, 0.8, 0, 1, easeOutQuart)`)
 * - Multi-keyframe track (`keyframes(0:0.2:easeOutQuad, 1.5:0.8:easeInOutCubic, 3:0.5)`)
 */
export function parseAnimatableSpec(
  raw: string | undefined,
  prop: string,
  line: number,
  errors: DslError[],
  fallback: number,
  startTime: number,
  endTime: number,
  validateRange?: { min: number; max: number; hint: string },
): AnimatableNumber {
  if (raw === undefined) return fallback;
  const trimmed = raw.trim();

  // spring(from->to@start, stiffness, damping) OR spring(from, to, start, stiffness, damping)
  const springMatch = /^spring\((.+)\)$/i.exec(trimmed);
  if (springMatch) {
    const args = springMatch[1].split(',').map((s) => s.trim()).filter(Boolean);
    let fromVal = fallback;
    let toVal = fallback;
    let triggerStart = startTime;
    let stiffness = 220;
    let damping = 18;

    if (args[0]?.includes('->')) {
      const [rangePart, atPart] = args[0].split('@');
      const [fromStr, toStr] = rangePart.split('->');
      fromVal = parseFiniteNum(fromStr, `${prop}.from`, line, errors, fallback);
      toVal = parseFiniteNum(toStr, `${prop}.to`, line, errors, fallback);
      if (atPart !== undefined) {
        triggerStart = parseFiniteNum(atPart, `${prop}.startTime`, line, errors, startTime);
      }
      if (args[1] !== undefined) stiffness = Math.max(1, parseFiniteNum(args[1], `${prop}.stiffness`, line, errors, 220));
      if (args[2] !== undefined) damping = Math.max(0.1, parseFiniteNum(args[2], `${prop}.damping`, line, errors, 18));
    } else {
      fromVal = parseFiniteNum(args[0], `${prop}.from`, line, errors, fallback);
      toVal = parseFiniteNum(args[1], `${prop}.to`, line, errors, fallback);
      if (args[2] !== undefined) triggerStart = parseFiniteNum(args[2], `${prop}.startTime`, line, errors, startTime);
      if (args[3] !== undefined) stiffness = Math.max(1, parseFiniteNum(args[3], `${prop}.stiffness`, line, errors, 220));
      if (args[4] !== undefined) damping = Math.max(0.1, parseFiniteNum(args[4], `${prop}.damping`, line, errors, 18));
    }

    if (
      !checkAnimValueRange(fromVal, prop, line, errors, validateRange)
      || !checkAnimValueRange(toVal, prop, line, errors, validateRange)
    ) {
      return fallback;
    }

    return {
      kind: 'spring',
      from: fromVal,
      to: toVal,
      startTime: Math.max(0, triggerStart),
      spring: { stiffness, damping },
    };
  }

  // ease(from->to@t0..t1, easeName) OR ease(from, to, t0, t1, easeName)
  const easeMatch = /^ease\((.+)\)$/i.exec(trimmed);
  if (easeMatch) {
    const args = easeMatch[1].split(',').map((s) => s.trim()).filter(Boolean);
    let fromVal = fallback;
    let toVal = fallback;
    let t0 = startTime;
    let t1 = Math.max(startTime + 0.05, endTime);
    let easing: EasingName = 'easeOutQuad';

    if (args[0]?.includes('->')) {
      const [rangePart, timingPart] = args[0].split('@');
      const [fromStr, toStr] = rangePart.split('->');
      fromVal = parseFiniteNum(fromStr, `${prop}.from`, line, errors, fallback);
      toVal = parseFiniteNum(toStr, `${prop}.to`, line, errors, fallback);
      if (timingPart && timingPart.includes('..')) {
        const [s0, s1] = timingPart.split('..');
        t0 = parseFiniteNum(s0, `${prop}.start`, line, errors, t0);
        t1 = parseFiniteNum(s1, `${prop}.end`, line, errors, t1);
      }
      if (args[1] !== undefined) {
        easing = parseEnumValue(args[1], DSL_EASINGS, 'easing', line, errors, 'easeOutQuad');
      }
    } else {
      fromVal = parseFiniteNum(args[0], `${prop}.from`, line, errors, fallback);
      toVal = parseFiniteNum(args[1], `${prop}.to`, line, errors, fallback);
      if (args[2] !== undefined) t0 = parseFiniteNum(args[2], `${prop}.start`, line, errors, t0);
      if (args[3] !== undefined) t1 = parseFiniteNum(args[3], `${prop}.end`, line, errors, t1);
      if (args[4] !== undefined) easing = parseEnumValue(args[4], DSL_EASINGS, 'easing', line, errors, 'easeOutQuad');
    }

    if (t1 < t0) {
      const tmp = t0;
      t0 = t1;
      t1 = tmp;
    }

    if (
      !checkAnimValueRange(fromVal, prop, line, errors, validateRange)
      || !checkAnimValueRange(toVal, prop, line, errors, validateRange)
    ) {
      return fallback;
    }

    return [
      { t: t0, value: fromVal, easing },
      { t: t1, value: toVal },
    ];
  }

  // keyframes(t0:v0[:easing], t1:v1[:easing], ...)
  const kfMatch = /^(?:keyframes|kf)\((.+)\)$/i.exec(trimmed);
  if (kfMatch) {
    const entries = kfMatch[1].split(/[|,]/).map((s) => s.trim()).filter(Boolean);
    const frames: Array<{ t: number; value: number; easing?: EasingName }> = [];
    for (const entry of entries) {
      const parts = entry.split(':').map((s) => s.trim());
      if (parts.length < 2) continue;
      const t = parseFiniteNum(parts[0], `${prop}.t`, line, errors, startTime);
      const val = parseFiniteNum(parts[1], `${prop}.value`, line, errors, fallback);
      if (!checkAnimValueRange(val, prop, line, errors, validateRange)) {
        return fallback;
      }
      const easing = parts[2]
        ? parseEnumValue(parts[2], DSL_EASINGS, 'easing', line, errors, 'easeOutQuad')
        : undefined;
      frames.push(easing ? { t, value: val, easing } : { t, value: val });
    }
    if (frames.length >= 2) {
      frames.sort((a, b) => a.t - b.t);
      return frames;
    }
    if (frames.length === 1) {
      return frames[0].value;
    }
  }

  if (!trimmed.includes('->')) {
    const val = parseFiniteNum(trimmed, prop, line, errors, fallback);
    if (!checkAnimValueRange(val, prop, line, errors, validateRange)) {
      return fallback;
    }
    return val;
  }

  const [rangePart, timingPart] = trimmed.split('@');
  const [fromStr, toStr] = rangePart.split('->');
  const fromVal = parseFiniteNum(fromStr, `${prop} (from)`, line, errors, fallback);
  const toVal = parseFiniteNum(toStr, `${prop} (to)`, line, errors, fallback);

  if (validateRange) {
    if (fromVal < validateRange.min || fromVal > validateRange.max || toVal < validateRange.min || toVal > validateRange.max) {
      errors.push({
        line,
        code: 'DSL_OUT_OF_RANGE',
        message: `Animated "${prop}" (${fromVal}->${toVal}) must stay within ${validateRange.min}..${validateRange.max}`,
        hint: validateRange.hint,
      });
      return fallback;
    }
  }

  let t0 = startTime;
  let t1 = Math.max(startTime + 0.05, endTime);
  let easing: EasingName = 'easeOutQuad';

  if (timingPart) {
    const [timesStr, easeStr] = timingPart.split(':');
    if (timesStr && timesStr.includes('..')) {
      const [s0, s1] = timesStr.split('..');
      t0 = parseFiniteNum(s0, `${prop} start`, line, errors, t0);
      t1 = parseFiniteNum(s1, `${prop} end`, line, errors, t1);
      if (t1 < t0) {
        const tmp = t0;
        t0 = t1;
        t1 = tmp;
      }
    }
    if (easeStr) {
      easing = parseEnumValue(easeStr, DSL_EASINGS, 'easing', line, errors, 'easeOutQuad');
    }
  }

  return [
    { t: t0, value: fromVal, easing },
    { t: t1, value: toVal },
  ];
}

export function parseAnimatableCoord(
  raw: string | undefined,
  prop: string,
  line: number,
  errors: DslError[],
  fallback: number,
  startTime: number,
  endTime: number,
  inContainer: boolean,
): AnimatableNumber {
  if (raw === undefined) return fallback;
  const minBound = inContainer ? -1 : -0.5;
  const maxBound = 1.5;
  return parseAnimatableSpec(raw, prop, line, errors, fallback, startTime, endTime, {
    min: minBound,
    max: maxBound,
    hint: `Use normalized 0..1 coordinates (e.g. ${prop}=0.5 or ${prop}=0.2->0.8@0..1), never raw px.`,
  });
}

export function scaleAnimatableValue(
  anim: AnimatableNumber,
  factor: number,
): AnimatableNumber {
  if (typeof anim === 'number') return Number((anim * factor).toFixed(4));
  if (Array.isArray(anim)) {
    return anim.map((kf) => ({ ...kf, value: Number((kf.value * factor).toFixed(4)) }));
  }
  if (anim.kind === 'spring') {
    return {
      ...anim,
      from: Number((anim.from * factor).toFixed(4)),
      to: Number((anim.to * factor).toFixed(4)),
    };
  }
  if (anim.kind === 'wave') {
    return {
      ...anim,
      base: Number((anim.base * factor).toFixed(4)),
      amplitude: Number((anim.amplitude * factor).toFixed(4)),
    };
  }
  return anim;
}

export function parseFontFamily(
  raw: string | undefined,
  line: number,
  errors: DslError[],
  fallback: StudioFontFamily = 'Space Grotesk',
): StudioFontFamily {
  if (!raw) return fallback;
  const cleaned = raw.trim();
  const normalized = cleaned.replace(/_/g, ' ');
  return parseEnumValue(normalized, DSL_FONTS, 'font', line, errors, fallback);
}

export function parseStyleProps(
  attrs: Record<string, string>,
  line: number,
  errors: DslError[],
): LayerStyleProps {
  const style: LayerStyleProps = {};

  const shadowRaw = pickAttr(attrs, 'shadow');
  if (shadowRaw !== undefined) {
    const parts = shadowRaw.split(/[|,]/).map((p) => p.trim()).filter(Boolean);
    const blur = parseNormalizedFraction(parts[0], 'shadow.blur', line, errors, 0.02, true);
    const offsetX = parts[1] !== undefined
      ? parseNormalizedFraction(parts[1], 'shadow.offsetX', line, errors, 0, true)
      : 0;
    const offsetY = parts[2] !== undefined
      ? parseNormalizedFraction(parts[2], 'shadow.offsetY', line, errors, 0.008, true)
      : 0.008;
    const color = parts[3] ?? 'rgba(0,0,0,0.35)';
    style.shadow = { blur, offsetX, offsetY, color };
  }

  const dashRaw = pickAttr(attrs, 'strokedash', 'dash');
  if (dashRaw !== undefined) {
    const parts = dashRaw.split(/[|,]/).map((p) => p.trim()).filter(Boolean);
    const values = parts.map((p) =>
      parseNormalizedFraction(p, 'strokeDash', line, errors, 0.02, true),
    );
    if (values.length > 0) style.strokeDash = values;
  }

  const gradRaw = pickAttr(attrs, 'fillgradient', 'gradient');
  if (gradRaw !== undefined) {
    // Formats: "linear:45:#38BDF8,#6366F1" or "radial:#F59E0B,#EF4444" or "#38BDF8,#6366F1"
    const segments = gradRaw.split(':').map((s) => s.trim());
    let type: 'linear' | 'radial' = 'linear';
    let angle: number | undefined;
    let colorsPart = gradRaw;

    if (segments[0] === 'linear' || segments[0] === 'radial') {
      type = segments[0];
      if (segments.length === 3) {
        angle = parseFiniteNum(segments[1], 'fillGradient.angle', line, errors, 90);
        colorsPart = segments[2];
      } else if (segments.length === 2) {
        colorsPart = segments[1];
      }
    }

    const stopsRaw = colorsPart.split(/[|,]/).map((s) => s.trim()).filter(Boolean);
    if (stopsRaw.length < 2) {
      errors.push({
        line,
        code: 'DSL_INVALID_GRADIENT',
        message: `fillGradient requires at least 2 color stops: "${gradRaw}"`,
        hint: 'Example: fillGradient="linear:45:#38BDF8,#6366F1" or "radial:#F59E0B,#EF4444".',
      });
    } else {
      style.fillGradient = {
        type,
        ...(angle !== undefined ? { angle } : {}),
        stops: stopsRaw.map((color, idx) => ({
          offset: Number((idx / (stopsRaw.length - 1)).toFixed(4)),
          color,
        })),
      };
    }
  }

  return style;
}

export function parseCommonLayerMeta(
  attrs: Record<string, string>,
  line: number,
  defaultStart: number,
  defaultEnd: number,
  errors: DslError[],
): Pick<LayerBase, 'visible' | 'startTime' | 'endTime' | 'zIndex' | 'allowOverlap' | 'role' | 'screenSpace' | 'attachTo' | 'layout'> & LayerStyleProps {
  const startTime = parseFiniteNum(pickAttr(attrs, 'start', 'starttime'), 'start', line, errors, defaultStart);
  const endTime = parseFiniteNum(pickAttr(attrs, 'end', 'endtime'), 'end', line, errors, defaultEnd);

  if (startTime < 0) {
    errors.push({
      line,
      code: 'DSL_INVALID_TIME',
      message: `start (${startTime}) must be >= 0`,
      hint: 'Use a non-negative time in seconds (e.g. start=0).',
    });
  }
  if (endTime <= startTime) {
    errors.push({
      line,
      code: 'DSL_INVALID_TIME',
      message: `end (${endTime}) must be greater than start (${startTime})`,
      hint: `Set end > ${startTime} (seconds).`,
    });
  }

  const zRaw = pickAttr(attrs, 'z', 'zindex');
  const zIndex = zRaw !== undefined ? parseFiniteNum(zRaw, 'zIndex', line, errors, 0) : undefined;
  const visible = parseBool(pickAttr(attrs, 'visible'), 'visible', line, errors);
  const allowOverlap = parseBool(pickAttr(attrs, 'allowoverlap'), 'allowOverlap', line, errors);
  const screenSpace = parseBool(pickAttr(attrs, 'screenspace'), 'screenSpace', line, errors);
  const roleRaw = pickAttr(attrs, 'role');
  const role = roleRaw !== undefined
    ? parseEnumValue(roleRaw, DSL_ROLES, 'role', line, errors, 'content')
    : undefined;
  const attachTo = pickAttr(attrs, 'attachto');

  const growRaw = pickAttr(attrs, 'grow');
  const basisRaw = pickAttr(attrs, 'basis');
  const minWRaw = pickAttr(attrs, 'minwidth', 'minw');
  const minHRaw = pickAttr(attrs, 'minheight', 'minh');

  let layout: LayerBase['layout'];
  if (growRaw !== undefined || basisRaw !== undefined || minWRaw !== undefined || minHRaw !== undefined) {
    layout = {
      ...(growRaw !== undefined ? { grow: parseFiniteNum(growRaw, 'grow', line, errors, 1) } : {}),
      ...(basisRaw !== undefined ? { basis: parseNormalizedFraction(basisRaw, 'basis', line, errors, 0.25, true) } : {}),
      ...(minWRaw !== undefined ? { minWidth: parseNormalizedFraction(minWRaw, 'minWidth', line, errors, 0.1, true) } : {}),
      ...(minHRaw !== undefined ? { minHeight: parseNormalizedFraction(minHRaw, 'minHeight', line, errors, 0.1, true) } : {}),
    };
  }

  const style = parseStyleProps(attrs, line, errors);

  return {
    startTime: Math.max(0, startTime),
    endTime: endTime > startTime ? endTime : Math.max(0.1, startTime + 1),
    ...(visible !== undefined ? { visible } : {}),
    ...(zIndex !== undefined ? { zIndex } : {}),
    ...(allowOverlap !== undefined ? { allowOverlap } : {}),
    ...(role !== undefined ? { role } : {}),
    ...(screenSpace !== undefined ? { screenSpace } : {}),
    ...(attachTo !== undefined ? { attachTo } : {}),
    ...(layout ? { layout } : {}),
    ...style,
  };
}

export function parseFontSizePx(
  raw: string | undefined,
  line: number,
  errors: DslError[],
  minStageDim: number,
  defaultNormalized = 0.045,
): number {
  if (raw === undefined) return Math.round(defaultNormalized * minStageDim);
  const val = parseFiniteNum(raw, 'fontSize', line, errors, defaultNormalized);
  if (val <= 0) {
    errors.push({
      line,
      code: 'DSL_OUT_OF_RANGE',
      message: `fontSize (${val}) must be > 0`,
      hint: 'Use a normalized 0..1 fraction of stage size (e.g. fontSize=0.045).',
    });
    return Math.round(defaultNormalized * minStageDim);
  }
  return val <= 1 ? Math.max(10, Math.round(val * minStageDim)) : Math.min(240, val);
}

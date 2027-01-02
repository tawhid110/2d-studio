import type {
  BackgroundLayerSpec,
  GaugeThreshold,
  LayerSpec,
  RigPoseSpec,
  RigPropSpec,
  SplitCompareBarSpec,
  ThemeId,
  TransformSpec,
} from '../core/schema';
import { getIconVectorPath } from '../core/icons';
import { getThemeTokens } from '../core/themes';
import { applyMotionPresets } from './motionPresets';
import {
  DSL_BACKDROPS,
  DSL_BUBBLE_STYLES,
  DSL_CODE_LANGUAGES,
  DSL_EASINGS,
  DSL_FX_VARIANTS,
  DSL_GAUGE_VARIANTS,
  DSL_ICONS,
  DSL_IMAGE_FITS,
  DSL_MOCKUP_DEVICES,
  DSL_SHAPES,
  DSL_SOLIDS,
  DSL_TAIL_DIRECTIONS,
  DSL_WAVE_MODES,
  type DslError,
  type ParsedDirectiveLine,
} from './types';
import {
  parseAnimatableCoord,
  parseAnimatableSpec,
  parseBool,
  parseCommonLayerMeta,
  parseEnumValue,
  parseFiniteNum,
  parseFontFamily,
  parseFontSizePx,
  parseNormalizedCoord,
  parseNormalizedFraction,
  pickAttr,
  scaleAnimatableValue,
} from './valueParsers';

export interface LayerBuildContext {
  stageWidth: number;
  stageHeight: number;
  sceneDuration: number;
  theme?: ThemeId;
  inContainer: boolean;
  containerKind?: 'group' | 'stack';
  nextId: (prefix: string) => string;
  errors: DslError[];
}

function themeColors(theme: ThemeId | undefined) {
  return theme ? getThemeTokens(theme) : getThemeTokens('dark_slate');
}

function buildTransform(
  attrs: Record<string, string>,
  line: number,
  start: number,
  end: number,
  ctx: LayerBuildContext,
  defaultX = 0.5,
  defaultY = 0.5,
): TransformSpec {
  const xRaw = pickAttr(attrs, 'x');
  const yRaw = pickAttr(attrs, 'y');
  const fallbackX = ctx.containerKind === 'stack' ? 0 : defaultX;
  const fallbackY = ctx.containerKind === 'stack' ? 0 : defaultY;
  const normX = parseAnimatableCoord(xRaw, 'x', line, ctx.errors, fallbackX, start, end, ctx.inContainer);
  const normY = parseAnimatableCoord(yRaw, 'y', line, ctx.errors, fallbackY, start, end, ctx.inContainer);

  const scaleRaw = pickAttr(attrs, 'scale');
  const scaleXRaw = pickAttr(attrs, 'scalex') ?? scaleRaw;
  const scaleYRaw = pickAttr(attrs, 'scaley') ?? scaleRaw;
  const rotRaw = pickAttr(attrs, 'rotation', 'rot');
  const opacityRaw = pickAttr(attrs, 'opacity');

  const transform: TransformSpec = {
    x: ctx.inContainer ? normX : scaleAnimatableValue(normX, ctx.stageWidth),
    y: ctx.inContainer ? normY : scaleAnimatableValue(normY, ctx.stageHeight),
  };

  if (scaleXRaw !== undefined) {
    transform.scaleX = parseAnimatableSpec(scaleXRaw, 'scaleX', line, ctx.errors, 1, start, end);
  }
  if (scaleYRaw !== undefined) {
    transform.scaleY = parseAnimatableSpec(scaleYRaw, 'scaleY', line, ctx.errors, 1, start, end);
  }
  if (rotRaw !== undefined) {
    const degAnim = parseAnimatableSpec(rotRaw, 'rotation', line, ctx.errors, 0, start, end);
    // Accept degrees in DSL when abs > 2*PI or convert degrees cleanly via rotDeg/rotation
    transform.rotation = scaleAnimatableValue(degAnim, Math.PI / 180);
  }
  if (opacityRaw !== undefined) {
    transform.opacity = parseAnimatableSpec(opacityRaw, 'opacity', line, ctx.errors, 1, start, end, {
      min: 0,
      max: 1,
      hint: 'Opacity must be between 0 and 1.',
    });
  }

  return applyMotionPresets(transform, attrs, line, start, end, {
    stageWidth: ctx.stageWidth,
    stageHeight: ctx.stageHeight,
    inContainer: ctx.inContainer,
    errors: ctx.errors,
  });
}

function presetRigPose(preset: string, start: number, end: number): RigPoseSpec {
  const mid = Number(((start + end) / 2).toFixed(2));
  switch (preset.toLowerCase()) {
    case 'wave':
      return {
        torsoLean: [{ t: start, value: -0.05 }, { t: mid, value: 0.08 }, { t: end, value: -0.04 }],
        headTilt: [{ t: start, value: -0.08 }, { t: mid, value: 0.1 }, { t: end, value: 0 }],
        shoulderL: 0.35,
        elbowL: -0.35,
        shoulderR: [{ t: start, value: -2.2 }, { t: mid, value: -2.55 }, { t: end, value: -2.15 }],
        elbowR: [{ t: start, value: -0.5 }, { t: mid, value: 0.35 }, { t: end, value: -0.45 }],
        hipL: 0.14,
        kneeL: 0.05,
        hipR: -0.14,
        kneeR: -0.05,
      };
    case 'point':
      return {
        torsoLean: 0.1,
        headTilt: -0.06,
        shoulderL: 0.3,
        elbowL: -0.25,
        shoulderR: -1.45,
        elbowR: -0.12,
        hipL: 0.18,
        kneeL: 0.06,
        hipR: -0.16,
        kneeR: -0.04,
      };
    case 'cheer':
      return {
        torsoLean: 0,
        headTilt: [{ t: start, value: -0.06 }, { t: mid, value: 0.08 }, { t: end, value: 0 }],
        shoulderL: 2.45,
        elbowL: 0.25,
        shoulderR: -2.45,
        elbowR: -0.25,
        hipL: 0.2,
        kneeL: 0.08,
        hipR: -0.2,
        kneeR: -0.08,
        squashY: [{ t: start, value: 0.92 }, { t: mid, value: 1.06 }, { t: end, value: 1 }],
      };
    case 'shrug':
      return {
        torsoLean: -0.04,
        headTilt: 0.14,
        shoulderL: 1.15,
        elbowL: -1.3,
        shoulderR: -1.15,
        elbowR: 1.3,
        hipL: 0.14,
        kneeL: 0.04,
        hipR: -0.14,
        kneeR: -0.04,
      };
    default:
      return {
        torsoLean: 0.02,
        headTilt: 0,
        shoulderL: 0.35,
        elbowL: -0.35,
        shoulderR: -0.35,
        elbowR: 0.35,
        hipL: 0.15,
        kneeL: 0.05,
        hipR: -0.15,
        kneeR: -0.05,
      };
  }
}

export function buildBackgroundSpec(
  rawStyle: string | undefined,
  rawColors: string | undefined,
  parallaxRaw: string | undefined,
  sceneId: string,
  duration: number,
  theme: ThemeId | undefined,
  line: number,
  errors: DslError[],
): BackgroundLayerSpec {
  const tokens = themeColors(theme);
  const style = parseEnumValue(rawStyle, DSL_BACKDROPS, 'backdrop', line, errors, 'solid');
  const colors = rawColors
    ? rawColors.split(/[|,]/).map((c) => c.trim()).filter(Boolean)
    : style === 'solid'
      ? [tokens.color]
      : [tokens.color, tokens.accent];
  const parallax = parallaxRaw !== undefined
    ? parseNormalizedFraction(parallaxRaw, 'parallax', line, errors, 0, true)
    : undefined;

  return {
    id: `${sceneId}-bg`,
    type: 'background',
    role: 'decoration',
    startTime: 0,
    endTime: duration,
    style,
    colors: colors.length > 0 ? colors : [tokens.color],
    ...(parallax !== undefined ? { parallax } : {}),
  };
}

export function buildLayerFromDirective(
  dir: ParsedDirectiveLine,
  ctx: LayerBuildContext,
  fencedCode?: string,
): LayerSpec | null {
  const { keyword, positional, attrs, line } = dir;
  const tokens = themeColors(ctx.theme);
  const minDim = Math.min(ctx.stageWidth, ctx.stageHeight);
  const meta = parseCommonLayerMeta(attrs, line, 0, ctx.sceneDuration, ctx.errors);
  const id = pickAttr(attrs, 'id') ?? ctx.nextId(keyword.toLowerCase());

  switch (keyword) {
    case 'TEXT': {
      const text = positional[0] ?? pickAttr(attrs, 'text') ?? 'Title';
      const fontFamily = parseFontFamily(pickAttr(attrs, 'font', 'fontfamily'), line, ctx.errors, 'Space Grotesk');
      const fontSize = parseFontSizePx(pickAttr(attrs, 'fontsize', 'size'), line, ctx.errors, minDim, 0.048);
      const weightNum = parseFiniteNum(pickAttr(attrs, 'weight', 'fontweight'), 'fontWeight', line, ctx.errors, 700);
      const fontWeight: 400 | 600 | 700 = weightNum >= 700 ? 700 : weightNum >= 600 ? 600 : 400;
      const maxWNorm = parseNormalizedFraction(pickAttr(attrs, 'maxw', 'maxwidth', 'w', 'width'), 'maxWidth', line, ctx.errors, 0.84);
      const align = parseEnumValue(pickAttr(attrs, 'align'), ['left', 'center', 'right', 'start', 'end'] as const, 'align', line, ctx.errors, 'center');
      const direction = parseEnumValue(pickAttr(attrs, 'dir', 'direction'), ['ltr', 'rtl', 'auto'] as const, 'direction', line, ctx.errors, 'auto');
      const backdropColor = pickAttr(attrs, 'backdrop', 'backdropcolor', 'bg');

      return {
        ...meta,
        id,
        type: 'text',
        transform: buildTransform(attrs, line, meta.startTime, meta.endTime, ctx, 0.5, 0.45),
        text,
        fontFamily,
        fontSize,
        fontWeight,
        color: pickAttr(attrs, 'color') ?? tokens.text,
        maxWidth: ctx.inContainer ? maxWNorm : Math.round(maxWNorm * ctx.stageWidth),
        align,
        direction,
        ...(backdropColor ? { backdropColor, backdropPadding: 16, backdropRadius: 12 } : {}),
      };
    }

    case 'SHAPE': {
      const shapeToken = positional[0] ?? pickAttr(attrs, 'shape', 'kind') ?? 'rect';
      const shape = parseEnumValue(shapeToken, DSL_SHAPES, 'shape', line, ctx.errors, 'rect');
      const wNorm = parseNormalizedFraction(pickAttr(attrs, 'w', 'width'), 'width', line, ctx.errors, 0.32);
      const hNorm = parseNormalizedFraction(pickAttr(attrs, 'h', 'height'), 'height', line, ctx.errors, 0.16);
      const rNorm = parseNormalizedFraction(pickAttr(attrs, 'r', 'radius'), 'radius', line, ctx.errors, 0.12);
      const lineWidth = parseFiniteNum(pickAttr(attrs, 'linewidth', 'strokeWidth'), 'lineWidth', line, ctx.errors, 4);
      const cornerRadius = parseFiniteNum(pickAttr(attrs, 'cornerradius', 'cr'), 'cornerRadius', line, ctx.errors, 12);
      const sides = Math.max(3, Math.round(parseFiniteNum(pickAttr(attrs, 'sides'), 'sides', line, ctx.errors, 6)));
      const drawProgressRaw = pickAttr(attrs, 'drawprogress', 'reveal');

      const fill = pickAttr(attrs, 'fill', 'color') ?? (shape === 'line' || shape === 'arrow' || shape === 'arc' ? undefined : tokens.accent);
      const stroke = pickAttr(attrs, 'stroke') ?? (fill ? undefined : tokens.accent);

      const x2Raw = pickAttr(attrs, 'x2');
      const y2Raw = pickAttr(attrs, 'y2');
      const x2Norm = parseNormalizedCoord(x2Raw, 'x2', line, ctx.errors, 0.2, true);
      const y2Norm = parseNormalizedCoord(y2Raw, 'y2', line, ctx.errors, 0, true);

      return {
        ...meta,
        id,
        type: 'shape',
        shape,
        transform: buildTransform(attrs, line, meta.startTime, meta.endTime, ctx, 0.5, 0.5),
        width: ctx.inContainer ? wNorm : Math.round(wNorm * ctx.stageWidth),
        height: ctx.inContainer ? hNorm : Math.round(hNorm * ctx.stageHeight),
        radius: ctx.inContainer ? rNorm : Math.round(rNorm * minDim),
        cornerRadius,
        sides,
        ...(fill ? { fill } : {}),
        ...(stroke ? { stroke } : {}),
        lineWidth,
        ...(x2Raw !== undefined ? { x2: ctx.inContainer ? x2Norm : Math.round(x2Norm * ctx.stageWidth) } : {}),
        ...(y2Raw !== undefined ? { y2: ctx.inContainer ? y2Norm : Math.round(y2Norm * ctx.stageHeight) } : {}),
        ...(drawProgressRaw !== undefined
          ? {
              drawProgress: parseAnimatableSpec(drawProgressRaw, 'drawProgress', line, ctx.errors, 1, meta.startTime, meta.endTime, {
                min: 0,
                max: 1,
                hint: 'drawProgress must be between 0 and 1.',
              }),
            }
          : {}),
        ...(shape === 'path'
          ? {
              path: {
                viewBox: { x: 0, y: 0, width: 100, height: 100 },
                points: [
                  { x: 10, y: 80 },
                  { x: 40, y: 25 },
                  { x: 70, y: 65 },
                  { x: 95, y: 15 },
                ],
              },
            }
          : {}),
      };
    }

    case 'WAVE': {
      const mode = parseEnumValue(pickAttr(attrs, 'mode') ?? positional[0], DSL_WAVE_MODES, 'wave mode', line, ctx.errors, 'bars');
      const wNorm = parseNormalizedFraction(pickAttr(attrs, 'w', 'width', 'length'), 'width', line, ctx.errors, 0.72);
      const hNorm = parseNormalizedFraction(pickAttr(attrs, 'h', 'height'), 'height', line, ctx.errors, 0.14);
      const ampNorm = parseNormalizedFraction(pickAttr(attrs, 'amp', 'amplitude'), 'amplitude', line, ctx.errors, 0.06);
      const cycles = parseFiniteNum(pickAttr(attrs, 'cycles'), 'cycles', line, ctx.errors, 2.5);
      const phaseSpeed = parseFiniteNum(pickAttr(attrs, 'speed', 'phasespeed'), 'phaseSpeed', line, ctx.errors, 4);
      const barCount = Math.max(2, Math.round(parseFiniteNum(pickAttr(attrs, 'bars', 'barcount'), 'barCount', line, ctx.errors, 24)));
      const fillOpacity = parseNormalizedFraction(pickAttr(attrs, 'fillopacity'), 'fillOpacity', line, ctx.errors, 0.72, true);
      const mirror = parseBool(pickAttr(attrs, 'mirror'), 'mirror', line, ctx.errors, true) ?? true;
      const harmonics = Math.max(1, Math.round(parseFiniteNum(pickAttr(attrs, 'harmonics'), 'harmonics', line, ctx.errors, 1)));

      return {
        ...meta,
        id,
        type: 'shape',
        shape: 'wave',
        transform: buildTransform(attrs, line, meta.startTime, meta.endTime, ctx, 0.5, 0.62),
        width: ctx.inContainer ? wNorm : Math.round(wNorm * ctx.stageWidth),
        height: ctx.inContainer ? hNorm : Math.round(hNorm * ctx.stageHeight),
        fill: pickAttr(attrs, 'fill', 'color') ?? tokens.accent,
        stroke: pickAttr(attrs, 'stroke') ?? tokens.text,
        lineWidth: parseFiniteNum(pickAttr(attrs, 'linewidth'), 'lineWidth', line, ctx.errors, 3),
        wave: {
          length: ctx.inContainer ? wNorm : Math.round(wNorm * ctx.stageWidth),
          amplitude: ctx.inContainer ? ampNorm : Math.round(ampNorm * ctx.stageHeight),
          cycles,
          phaseSpeed,
          mode,
          barCount,
          fillOpacity,
          mirror,
          harmonics,
        },
      };
    }

    case 'RIG': {
      const posePreset = pickAttr(attrs, 'pose') ?? positional[0] ?? 'wave';
      const scaleVal = parseAnimatableSpec(pickAttr(attrs, 'scale'), 'scale', line, ctx.errors, 1.05, meta.startTime, meta.endTime);
      const strokeColor = pickAttr(attrs, 'color', 'stroke', 'strokecolor') ?? tokens.text;
      const accentColor = pickAttr(attrs, 'accent', 'accentcolor') ?? tokens.accent;
      const lineWidth = parseFiniteNum(pickAttr(attrs, 'linewidth'), 'lineWidth', line, ctx.errors, 12);
      const propRaw = pickAttr(attrs, 'prop');
      const props: RigPropSpec[] = [];
      if (propRaw) {
        // e.g. "handR:pointer:#E11D48" or "orb"
        const parts = propRaw.split(':');
        const anchor = parseEnumValue(parts[0], ['handL', 'handR', 'headTop', 'chest', 'footL', 'footR'] as const, 'rig anchor', line, ctx.errors, 'handR');
        const kind = parseEnumValue(parts[1], ['pointer', 'card', 'orb', 'spark'] as const, 'rig prop kind', line, ctx.errors, 'pointer');
        props.push({ anchor, kind, color: parts[2] ?? accentColor });
      }

      return {
        ...meta,
        id,
        type: 'rig',
        transform: buildTransform(attrs, line, meta.startTime, meta.endTime, ctx, 0.5, 0.58),
        scale: scaleVal,
        strokeColor,
        accentColor,
        lineWidth,
        pose: presetRigPose(posePreset, meta.startTime, meta.endTime),
        ...(props.length > 0 ? { props } : {}),
      };
    }

    case 'PLANE25D': {
      const wNorm = parseNormalizedFraction(pickAttr(attrs, 'w', 'width'), 'width', line, ctx.errors, 0.68);
      const hNorm = parseNormalizedFraction(pickAttr(attrs, 'h', 'height'), 'height', line, ctx.errors, 0.24);
      const tiltX = parseAnimatableSpec(pickAttr(attrs, 'tiltx'), 'tiltX', line, ctx.errors, 0.28, meta.startTime, meta.endTime);
      const tiltY = parseAnimatableSpec(pickAttr(attrs, 'tilty'), 'tiltY', line, ctx.errors, -0.22, meta.startTime, meta.endTime);
      const title = positional[0] ?? pickAttr(attrs, 'title');

      return {
        ...meta,
        id,
        type: 'plane25d',
        transform: buildTransform(attrs, line, meta.startTime, meta.endTime, ctx, 0.5, 0.5),
        width: ctx.inContainer ? wNorm : Math.round(wNorm * ctx.stageWidth),
        height: ctx.inContainer ? hNorm : Math.round(hNorm * ctx.stageHeight),
        tiltX,
        tiltY,
        fill: pickAttr(attrs, 'fill') ?? tokens.surface,
        stroke: pickAttr(attrs, 'stroke') ?? tokens.border,
        accentColor: pickAttr(attrs, 'accent', 'accentcolor') ?? tokens.accent,
        gridDivisions: Math.min(8, Math.max(2, Math.round(parseFiniteNum(pickAttr(attrs, 'grid', 'griddivisions'), 'gridDivisions', line, ctx.errors, 6)))),
        ...(title ? { title } : {}),
        ...(pickAttr(attrs, 'subtitle') ? { subtitle: pickAttr(attrs, 'subtitle') } : {}),
        ...(pickAttr(attrs, 'metric', 'metricvalue') ? { metricValue: pickAttr(attrs, 'metric', 'metricvalue') } : {}),
        ...(pickAttr(attrs, 'unit', 'metricunit') ? { metricUnit: pickAttr(attrs, 'unit', 'metricunit') } : {}),
      };
    }

    case 'SOLID25D': {
      const solid = parseEnumValue(positional[0] ?? pickAttr(attrs, 'solid', 'kind'), DSL_SOLIDS, 'solid', line, ctx.errors, 'octahedron');
      const sizeNorm = parseNormalizedFraction(pickAttr(attrs, 'size', 's'), 'size', line, ctx.errors, 0.16);
      const rotX = parseAnimatableSpec(pickAttr(attrs, 'rotx'), 'rotX', line, ctx.errors, 0.45, meta.startTime, meta.endTime);
      const rotY = parseAnimatableSpec(pickAttr(attrs, 'roty'), 'rotY', line, ctx.errors, 0.65, meta.startTime, meta.endTime);

      return {
        ...meta,
        id,
        type: 'solid25d',
        transform: buildTransform(attrs, line, meta.startTime, meta.endTime, ctx, 0.5, 0.48),
        solid,
        size: ctx.inContainer ? sizeNorm : Math.round(sizeNorm * minDim),
        rotX,
        rotY,
        baseColor: pickAttr(attrs, 'color', 'basecolor', 'fill') ?? tokens.accent,
        edgeColor: pickAttr(attrs, 'edgecolor', 'stroke') ?? tokens.text,
      };
    }

    case 'COUNTER': {
      const from = parseFiniteNum(pickAttr(attrs, 'from'), 'from', line, ctx.errors, 0);
      const to = parseFiniteNum(pickAttr(attrs, 'to'), 'to', line, ctx.errors, 100);
      const startSec = parseFiniteNum(pickAttr(attrs, 'startsec'), 'startSec', line, ctx.errors, meta.startTime);
      const durationSec = parseFiniteNum(
        pickAttr(attrs, 'duration', 'durationsec'),
        'durationSec',
        line,
        ctx.errors,
        Math.max(0.4, (meta.endTime - meta.startTime) * 0.75),
      );
      const decimals = Math.max(0, Math.min(6, Math.round(parseFiniteNum(pickAttr(attrs, 'decimals'), 'decimals', line, ctx.errors, 0))));
      const ease = parseEnumValue(pickAttr(attrs, 'ease', 'easing'), DSL_EASINGS, 'ease', line, ctx.errors, 'easeOutQuart');
      const fontSize = parseFontSizePx(pickAttr(attrs, 'fontsize', 'size'), line, ctx.errors, minDim, 0.08);
      const label = positional[0] ?? pickAttr(attrs, 'label');

      return {
        ...meta,
        id,
        type: 'counter',
        transform: buildTransform(attrs, line, meta.startTime, meta.endTime, ctx, 0.5, 0.48),
        from,
        to,
        startSec,
        durationSec: Math.max(0, durationSec),
        decimals,
        ease,
        color: pickAttr(attrs, 'color') ?? tokens.accent,
        fontSize,
        fontFamily: parseFontFamily(pickAttr(attrs, 'font', 'fontfamily'), line, ctx.errors, 'Space Grotesk'),
        ...(pickAttr(attrs, 'prefix') ? { prefix: pickAttr(attrs, 'prefix') } : {}),
        ...(pickAttr(attrs, 'suffix') ? { suffix: pickAttr(attrs, 'suffix') } : {}),
        ...(label ? { label } : {}),
      };
    }

    case 'CALLOUT': {
      const text = positional[0] ?? pickAttr(attrs, 'text') ?? 'Note';
      const targetX = parseNormalizedCoord(pickAttr(attrs, 'targetx', 'tx'), 'targetX', line, ctx.errors, 0.42, ctx.inContainer);
      const targetY = parseNormalizedCoord(pickAttr(attrs, 'targety', 'ty'), 'targetY', line, ctx.errors, 0.5, ctx.inContainer);
      const labelX = parseNormalizedCoord(pickAttr(attrs, 'labelx', 'lx'), 'labelX', line, ctx.errors, 0.68, ctx.inContainer);
      const labelY = parseNormalizedCoord(pickAttr(attrs, 'labely', 'ly'), 'labelY', line, ctx.errors, 0.36, ctx.inContainer);
      const elbowStyle = parseEnumValue(pickAttr(attrs, 'elbow', 'elbowstyle'), ['angled', 'straight'] as const, 'elbowStyle', line, ctx.errors, 'angled');
      const drawRaw = pickAttr(attrs, 'drawprogress', 'reveal');

      return {
        ...meta,
        id,
        type: 'callout',
        targetX: ctx.inContainer ? targetX : Math.round(targetX * ctx.stageWidth),
        targetY: ctx.inContainer ? targetY : Math.round(targetY * ctx.stageHeight),
        labelX: ctx.inContainer ? labelX : Math.round(labelX * ctx.stageWidth),
        labelY: ctx.inContainer ? labelY : Math.round(labelY * ctx.stageHeight),
        text,
        color: pickAttr(attrs, 'color') ?? tokens.accent,
        elbowStyle,
        ...(drawRaw !== undefined
          ? {
              drawProgress: parseAnimatableSpec(drawRaw, 'drawProgress', line, ctx.errors, 1, meta.startTime, meta.endTime, {
                min: 0,
                max: 1,
                hint: 'drawProgress must be between 0 and 1.',
              }),
            }
          : {}),
      };
    }

    case 'FX': {
      const variant = parseEnumValue(positional[0] ?? pickAttr(attrs, 'variant', 'kind'), DSL_FX_VARIANTS, 'fx variant', line, ctx.errors, 'pulse_rings');
      const xNorm = parseNormalizedCoord(pickAttr(attrs, 'x'), 'x', line, ctx.errors, 0.5, ctx.inContainer);
      const yNorm = parseNormalizedCoord(pickAttr(attrs, 'y'), 'y', line, ctx.errors, 0.5, ctx.inContainer);
      const rNorm = parseNormalizedFraction(pickAttr(attrs, 'r', 'radius'), 'radius', line, ctx.errors, 0.18);
      const startSec = parseFiniteNum(pickAttr(attrs, 'startsec'), 'startSec', line, ctx.errors, meta.startTime);
      const durationSec = Math.max(0.1, parseFiniteNum(pickAttr(attrs, 'duration', 'durationsec'), 'durationSec', line, ctx.errors, Math.max(0.5, meta.endTime - meta.startTime)));
      const count = Math.max(1, Math.round(parseFiniteNum(pickAttr(attrs, 'count'), 'count', line, ctx.errors, 12)));

      return {
        ...meta,
        id,
        type: 'fx',
        role: meta.role ?? 'decoration',
        variant,
        x: ctx.inContainer ? xNorm : Math.round(xNorm * ctx.stageWidth),
        y: ctx.inContainer ? yNorm : Math.round(yNorm * ctx.stageHeight),
        radius: ctx.inContainer ? rNorm : Math.round(rNorm * minDim),
        color: pickAttr(attrs, 'color') ?? tokens.accent,
        startSec,
        durationSec,
        count,
      };
    }

    case 'MOCKUP': {
      const device = parseEnumValue(positional[0] ?? pickAttr(attrs, 'device', 'kind'), DSL_MOCKUP_DEVICES, 'mockup device', line, ctx.errors, 'browser');
      const width = parseNormalizedFraction(pickAttr(attrs, 'w', 'width'), 'width', line, ctx.errors, 0.78);
      const height = parseNormalizedFraction(pickAttr(attrs, 'h', 'height'), 'height', line, ctx.errors, 0.24);
      const title = positional[1] ?? pickAttr(attrs, 'title');
      const url = pickAttr(attrs, 'url');
      const cornerRadiusRaw = pickAttr(attrs, 'cornerradius', 'cr');
      const cornerRadius = cornerRadiusRaw !== undefined
        ? parseNormalizedFraction(cornerRadiusRaw, 'cornerRadius', line, ctx.errors, 0.03, true)
        : undefined;

      return {
        ...meta,
        id,
        type: 'mockup',
        transform: buildTransform(attrs, line, meta.startTime, meta.endTime, ctx, 0.5, 0.36),
        width,
        height,
        device,
        ...(title ? { title } : {}),
        ...(url ? { url } : {}),
        ...(pickAttr(attrs, 'chromecolor') ? { chromeColor: pickAttr(attrs, 'chromecolor') } : {}),
        ...(pickAttr(attrs, 'screencolor') ? { screenColor: pickAttr(attrs, 'screencolor') } : {}),
        ...(pickAttr(attrs, 'bordercolor') ? { borderColor: pickAttr(attrs, 'bordercolor') } : {}),
        ...(cornerRadius !== undefined ? { cornerRadius } : {}),
      };
    }

    case 'CODE_BLOCK': {
      const language = parseEnumValue(pickAttr(attrs, 'lang', 'language') ?? positional[0], DSL_CODE_LANGUAGES, 'language', line, ctx.errors, 'ts');
      const width = parseNormalizedFraction(pickAttr(attrs, 'w', 'width'), 'width', line, ctx.errors, 0.82);
      const height = parseNormalizedFraction(pickAttr(attrs, 'h', 'height'), 'height', line, ctx.errors, 0.26);
      const code = fencedCode ?? pickAttr(attrs, 'code') ?? positional[1] ?? '// code';
      const lineNumbers = parseBool(pickAttr(attrs, 'linenumbers', 'numbers'), 'lineNumbers', line, ctx.errors, true);
      const highlightRaw = pickAttr(attrs, 'highlight', 'highlightlines');
      let highlightLines: number[] | undefined;
      if (highlightRaw) {
        const parsedLines = highlightRaw
          .split(/[|,]/)
          .map((n) => Number(n.trim()))
          .filter((n) => Number.isInteger(n) && n > 0);
        if (parsedLines.length > 0) highlightLines = parsedLines;
      }
      const revealRaw = pickAttr(attrs, 'reveal', 'revealprogress');

      return {
        ...meta,
        id,
        type: 'code_block',
        transform: buildTransform(attrs, line, meta.startTime, meta.endTime, ctx, 0.5, 0.5),
        width,
        height,
        code,
        language,
        ...(highlightLines ? { highlightLines } : {}),
        ...(lineNumbers !== undefined ? { lineNumbers } : {}),
        ...(revealRaw !== undefined
          ? {
              revealProgress: parseAnimatableSpec(revealRaw, 'revealProgress', line, ctx.errors, 1, meta.startTime, meta.endTime, {
                min: 0,
                max: 1,
                hint: 'revealProgress must be between 0 and 1.',
              }),
            }
          : {}),
      };
    }

    case 'SPEECH_BUBBLE': {
      const text = positional[0] ?? pickAttr(attrs, 'text') ?? 'Hello!';
      const width = parseNormalizedFraction(pickAttr(attrs, 'w', 'width'), 'width', line, ctx.errors, 0.74);
      const height = parseNormalizedFraction(pickAttr(attrs, 'h', 'height'), 'height', line, ctx.errors, 0.14);
      const style = parseEnumValue(pickAttr(attrs, 'style'), DSL_BUBBLE_STYLES, 'speech bubble style', line, ctx.errors, 'round');
      const tailDirection = parseEnumValue(pickAttr(attrs, 'tail', 'taildirection'), DSL_TAIL_DIRECTIONS, 'tailDirection', line, ctx.errors, 'bottom-left');
      const revealRaw = pickAttr(attrs, 'reveal', 'revealprogress');

      return {
        ...meta,
        id,
        type: 'speech_bubble',
        transform: buildTransform(attrs, line, meta.startTime, meta.endTime, ctx, 0.5, 0.34),
        width,
        height,
        text,
        style,
        tailDirection,
        ...(pickAttr(attrs, 'fill') ? { fill: pickAttr(attrs, 'fill') } : {}),
        ...(pickAttr(attrs, 'stroke') ? { stroke: pickAttr(attrs, 'stroke') } : {}),
        ...(pickAttr(attrs, 'textcolor', 'color') ? { textColor: pickAttr(attrs, 'textcolor', 'color') } : {}),
        ...(revealRaw !== undefined
          ? {
              revealProgress: parseAnimatableSpec(revealRaw, 'revealProgress', line, ctx.errors, 1, meta.startTime, meta.endTime, {
                min: 0,
                max: 1,
                hint: 'revealProgress must be between 0 and 1.',
              }),
            }
          : {}),
      };
    }

    case 'GAUGE': {
      const variant = parseEnumValue(positional[0] ?? pickAttr(attrs, 'variant', 'kind'), DSL_GAUGE_VARIANTS, 'gauge variant', line, ctx.errors, 'arc');
      const width = parseNormalizedFraction(pickAttr(attrs, 'w', 'width'), 'width', line, ctx.errors, 0.5);
      const height = parseNormalizedFraction(pickAttr(attrs, 'h', 'height'), 'height', line, ctx.errors, 0.2);
      const min = parseFiniteNum(pickAttr(attrs, 'min'), 'min', line, ctx.errors, 0);
      const max = parseFiniteNum(pickAttr(attrs, 'max'), 'max', line, ctx.errors, 100);
      const value = parseAnimatableSpec(pickAttr(attrs, 'value', 'val'), 'value', line, ctx.errors, 75, meta.startTime, meta.endTime);
      const label = positional[1] ?? pickAttr(attrs, 'label');
      const unit = pickAttr(attrs, 'unit');
      const thresholdsRaw = pickAttr(attrs, 'thresholds');
      let thresholds: GaugeThreshold[] | undefined;
      if (thresholdsRaw) {
        thresholds = [];
        for (const entry of thresholdsRaw.split(/[|,]/)) {
          const [atStr, color] = entry.split(':').map((s) => s.trim());
          const at = Number(atStr);
          if (Number.isFinite(at) && color) thresholds.push({ at, color });
        }
        if (thresholds.length === 0) thresholds = undefined;
      }

      return {
        ...meta,
        id,
        type: 'gauge',
        transform: buildTransform(attrs, line, meta.startTime, meta.endTime, ctx, 0.5, 0.56),
        width,
        height,
        variant,
        value,
        min,
        max: max > min ? max : min + 100,
        ...(label ? { label } : {}),
        ...(unit ? { unit } : {}),
        ...(pickAttr(attrs, 'trackcolor') ? { trackColor: pickAttr(attrs, 'trackcolor') } : {}),
        ...(pickAttr(attrs, 'fillcolor', 'color') ? { fillColor: pickAttr(attrs, 'fillcolor', 'color') } : {}),
        ...(thresholds ? { thresholds } : {}),
      };
    }

    case 'SPLIT_COMPARE': {
      const wNorm = parseNormalizedFraction(pickAttr(attrs, 'w', 'width'), 'width', line, ctx.errors, 0.86);
      const hNorm = parseNormalizedFraction(pickAttr(attrs, 'h', 'height'), 'height', line, ctx.errors, 0.36);
      const splitRatio = parseAnimatableSpec(
        pickAttr(attrs, 'splitratio', 'split'),
        'splitRatio',
        line,
        ctx.errors,
        0.5,
        meta.startTime,
        meta.endTime,
        { min: 0.15, max: 0.85, hint: 'splitRatio must be between 0.15 and 0.85.' },
      );
      const revealRaw = pickAttr(attrs, 'revealprogress', 'reveal');
      const revealProgress = revealRaw !== undefined
        ? parseAnimatableSpec(revealRaw, 'revealProgress', line, ctx.errors, 1, meta.startTime, meta.endTime, {
            min: 0,
            max: 1,
            hint: 'revealProgress must be between 0 and 1.',
          })
        : 1;

      const leftTitle = pickAttr(attrs, 'lefttitle', 'left') ?? positional[0] ?? 'Before';
      const rightTitle = pickAttr(attrs, 'righttitle', 'right') ?? positional[1] ?? 'After';
      const leftBadge = pickAttr(attrs, 'leftbadge') ?? 'A';
      const rightBadge = pickAttr(attrs, 'rightbadge') ?? 'B';
      const leftColor = pickAttr(attrs, 'leftcolor') ?? tokens.accent;
      const rightColor = pickAttr(attrs, 'rightcolor') ?? '#22C55E';
      const leftBg = pickAttr(attrs, 'leftbg') ?? tokens.surface;
      const rightBg = pickAttr(attrs, 'rightbg') ?? tokens.surface;

      const barsRaw = pickAttr(attrs, 'bars');
      const bars: SplitCompareBarSpec[] = [];
      if (barsRaw) {
        for (const entry of barsRaw.split(/[;|]/).map((s) => s.trim()).filter(Boolean)) {
          const parts = entry.split(':').map((s) => s.trim());
          if (parts.length < 3) continue;
          const label = parts[0] || 'Metric';
          const leftValue = parseFiniteNum(parts[1], 'bars.leftValue', line, ctx.errors, 50);
          const rightValue = parseFiniteNum(parts[2], 'bars.rightValue', line, ctx.errors, 80);
          const maxRaw = parts[3] !== undefined && parts[3] !== ''
            ? parseFiniteNum(parts[3], 'bars.maxValue', line, ctx.errors, Math.max(1, leftValue, rightValue))
            : Math.max(1, leftValue, rightValue);
          const unit = parts[4] ?? '';
          bars.push({
            label,
            leftValue,
            rightValue,
            maxValue: maxRaw > 0 ? maxRaw : 100,
            unit,
          });
        }
      }
      if (bars.length === 0) {
        bars.push({ label: 'Score', leftValue: 45, rightValue: 92, maxValue: 100, unit: '%' });
      }

      return {
        ...meta,
        id,
        type: 'splitCompare',
        transform: buildTransform(attrs, line, meta.startTime, meta.endTime, ctx, 0.5, 0.52),
        width: ctx.inContainer ? wNorm : Math.round(wNorm * ctx.stageWidth),
        height: ctx.inContainer ? hNorm : Math.round(hNorm * ctx.stageHeight),
        splitRatio,
        revealProgress,
        leftTitle,
        leftBadge,
        leftColor,
        leftBg,
        rightTitle,
        rightBadge,
        rightColor,
        rightBg,
        bars,
      };
    }

    case 'IMAGE': {
      const assetId = pickAttr(attrs, 'asset', 'assetid', 'src') ?? positional[0];
      if (!assetId || assetId.trim().length === 0) {
        ctx.errors.push({
          line,
          code: 'DSL_MISSING_ATTR',
          message: 'IMAGE directive requires an asset id (e.g. IMAGE asset=hero x=0.5 y=0.5 w=0.6 h=0.4)',
          hint: 'Pass asset=<id> matching an image uploaded in the Assets drawer.',
        });
      }
      const width = parseNormalizedFraction(pickAttr(attrs, 'w', 'width'), 'width', line, ctx.errors, 0.6);
      const height = parseNormalizedFraction(pickAttr(attrs, 'h', 'height'), 'height', line, ctx.errors, 0.4);
      const fit = parseEnumValue(pickAttr(attrs, 'fit'), DSL_IMAGE_FITS, 'image fit', line, ctx.errors, 'contain');
      const radiusRaw = pickAttr(attrs, 'radius', 'cornerradius', 'cr');
      const cornerRadius = radiusRaw !== undefined
        ? parseNormalizedFraction(radiusRaw, 'cornerRadius', line, ctx.errors, 0, true)
        : undefined;

      return {
        ...meta,
        id,
        type: 'image',
        assetId: assetId?.trim() || 'missing-asset',
        transform: buildTransform(attrs, line, meta.startTime, meta.endTime, ctx, 0.5, 0.5),
        width,
        height,
        fit,
        ...(cornerRadius !== undefined ? { cornerRadius } : {}),
      };
    }

    case 'ICON': {
      const iconName = parseEnumValue(
        positional[0] ?? pickAttr(attrs, 'name', 'icon'),
        DSL_ICONS,
        'icon name',
        line,
        ctx.errors,
        'sparkles',
      );
      const sizeNorm = parseNormalizedFraction(pickAttr(attrs, 'size', 'w', 'r'), 'size', line, ctx.errors, 0.14);
      const color = pickAttr(attrs, 'color', 'fill') ?? tokens.accent;
      const stroke = pickAttr(attrs, 'stroke') ?? (iconName === 'check' || iconName === 'code' || iconName === 'globe' || iconName === 'music' ? color : undefined);
      const fill = iconName === 'check' || iconName === 'code' || iconName === 'music' ? pickAttr(attrs, 'fill') : color;
      const lineWidth = parseFiniteNum(pickAttr(attrs, 'linewidth', 'strokeWidth'), 'lineWidth', line, ctx.errors, 5);
      const drawProgressRaw = pickAttr(attrs, 'drawprogress', 'reveal');

      return {
        ...meta,
        id,
        type: 'shape',
        shape: 'path',
        transform: buildTransform(attrs, line, meta.startTime, meta.endTime, ctx, 0.5, 0.5),
        width: ctx.inContainer ? sizeNorm : Math.round(sizeNorm * minDim),
        height: ctx.inContainer ? sizeNorm : Math.round(sizeNorm * minDim),
        ...(fill ? { fill } : {}),
        ...(stroke ? { stroke } : {}),
        lineWidth,
        ...(drawProgressRaw !== undefined
          ? {
              drawProgress: parseAnimatableSpec(drawProgressRaw, 'drawProgress', line, ctx.errors, 1, meta.startTime, meta.endTime, {
                min: 0,
                max: 1,
                hint: 'drawProgress must be between 0 and 1.',
              }),
            }
          : {}),
        path: getIconVectorPath(iconName),
      };
    }

    default:
      return null;
  }
}

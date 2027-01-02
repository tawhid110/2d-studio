/**
 * Pure deterministic scene evaluator: evalSceneAt(doc, t) -> EvaluatedFrame.
 * Produces a complete, JSON-serializable snapshot of all active layers at timestamp t.
 * Zero React or DOM-only dependencies.
 */

import { applyEasing, clamp, evalAnimatable, hash01, lerp, springAt } from './math';
import {
  SCENE_SCHEMA_VERSION,
  hasV2DocumentFeatures,
  migrateSceneDocument,
  type BackgroundLayerSpec,
  type AnimatableNumber,
  type CalloutLayerSpec,
  type CodeBlockLayerSpec,
  type CounterLayerSpec,
  type ConvexSolidKind,
  type FxLayerSpec,
  type GaugeLayerSpec,
  type GroupLayerSpec,
  type ImageFitMode,
  type ImageLayerSpec,
  type LayerSpec,
  type LayerStyleProps,
  type MockupLayerSpec,
  type Plane25DLayerSpec,
  type RigLayerSpec,
  type RigPropSpec,
  type SceneDocument,
  type SceneSegment,
  type SpeechBubbleLayerSpec,
  type ShapeLayerSpec,
  type StackLayerSpec,
  type Solid25DLayerSpec,
  type SplitCompareBarSpec,
  type SplitCompareLayerSpec,
  type StudioFontFamily,
  type TransitionType,
  type TextAlignMode,
  type TextDirection,
  type TextLayerSpec,
  type ThemeId,
} from './schema';
import type { RigJointAngles } from './rig';
import { computeStackSlots } from './layoutEngine';
import { projectConvexSolid, projectTiltedPlane } from './projector25d';
import { getThemeTokens } from './themes';

export interface EvaluatedTransform {
  x: number;
  y: number;
  scaleX: number;
  scaleY: number;
  rotation: number;
  opacity: number;
}

export interface EvaluatedBackgroundLayer {
  id: string;
  type: 'background';
  zIndex: number;
  screenSpace: boolean;
  transform: EvaluatedTransform;
  style: BackgroundLayerSpec['style'];
  colors: string[];
  angleDeg: number;
  parallax: number;
  seed?: number;
  grid?: {
    enabled: boolean;
    spacing: number;
    color: string;
    lineWidth: number;
    dotRadius: number;
    scrollOffsetY: number;
  };
}

export interface EvaluatedShapeLayer {
  id: string;
  type: 'shape';
  zIndex: number;
  screenSpace: boolean;
  transform: EvaluatedTransform;
  shape: ShapeLayerSpec['shape'];
  width: number;
  height: number;
  radius: number;
  cornerRadius: number;
  sides: number;
  fill?: string;
  stroke?: string;
  lineWidth: number;
  dash?: number[];
  strokeDash?: number[];
  fillGradient?: LayerStyleProps['fillGradient'];
  dashOffset: number;
  x2: number;
  y2: number;
  wave?: {
    length: number;
    amplitude: number;
    cycles: number;
    phase: number;
    samples: number;
    harmonics: number;
    mode?: NonNullable<NonNullable<ShapeLayerSpec['wave']>['mode']>;
    barCount?: number;
    fillOpacity?: number;
    mirror?: boolean;
  };
  orbit?: {
    rx: number;
    ry: number;
    dotCount: number;
    dotRadius: number;
    angleOffset: number;
    dotColor: string;
  };
  startAngle: number;
  endAngle: number;
  drawProgress: number;
  time: number;
  signalPulses?: ShapeLayerSpec['signalPulses'];
  path?: ShapeLayerSpec['path'];
}

export interface EvaluatedMockupLayer {
  id: string;
  type: 'mockup';
  zIndex: number;
  screenSpace: boolean;
  transform: EvaluatedTransform;
  width: number;
  height: number;
  device: NonNullable<MockupLayerSpec['device']>;
  title?: string;
  url?: string;
  chromeColor: string;
  screenColor: string;
  borderColor: string;
  cornerRadius: number;
}

export interface EvaluatedCodeBlockLayer {
  id: string;
  type: 'code_block';
  zIndex: number;
  screenSpace: boolean;
  transform: EvaluatedTransform;
  width: number;
  height: number;
  code: string;
  language: NonNullable<CodeBlockLayerSpec['language']>;
  highlightLines: number[];
  lineNumbers: boolean;
  revealProgress: number;
}

export interface EvaluatedSpeechBubbleLayer {
  id: string;
  type: 'speech_bubble';
  zIndex: number;
  screenSpace: boolean;
  transform: EvaluatedTransform;
  width: number;
  height: number;
  text: string;
  style: NonNullable<SpeechBubbleLayerSpec['style']>;
  tailDirection: NonNullable<SpeechBubbleLayerSpec['tailDirection']>;
  fill: string;
  stroke: string;
  textColor: string;
  revealProgress: number;
}

export interface EvaluatedGaugeLayer {
  id: string;
  type: 'gauge';
  zIndex: number;
  screenSpace: boolean;
  transform: EvaluatedTransform;
  width: number;
  height: number;
  variant: NonNullable<GaugeLayerSpec['variant']>;
  value: number;
  min: number;
  max: number;
  label?: string;
  unit?: string;
  trackColor: string;
  fillColor: string;
  thresholds: NonNullable<GaugeLayerSpec['thresholds']>;
}

export interface EvaluatedLayerStyle {
  shadow?: { color?: string; blur: number; offsetX: number; offsetY: number };
  strokeDash?: number[];
  fillGradient?: LayerStyleProps['fillGradient'];
}

export interface EvaluatedTextLayer {
  id: string;
  type: 'text';
  zIndex: number;
  screenSpace: boolean;
  transform: EvaluatedTransform;
  text: string;
  fontFamily: StudioFontFamily;
  fontSize: number;
  fontWeight: 400 | 600 | 700;
  color: string;
  maxWidth: number;
  lineHeight: number;
  align: TextAlignMode;
  direction: TextDirection;
  localTime: number;
  sceneTime: number;
  revealStart: number;
  revealDuration: number;
  lineStagger: number;
  backdropColor?: string;
  backdropPadding: number;
  backdropRadius: number;
}

export interface EvaluatedPlane25DLayer {
  id: string;
  type: 'plane25d';
  zIndex: number;
  screenSpace: boolean;
  transform: EvaluatedTransform;
  width: number;
  height: number;
  tiltX: number;
  tiltY: number;
  yawZ: number;
  focalLength: number;
  fill: string;
  stroke: string;
  gridColor?: string;
  gridDivisions: number;
  accentColor: string;
  title?: string;
  subtitle?: string;
  metricValue?: string;
  metricUnit?: string;
  waveformPhase: number;
}

export interface EvaluatedSolid25DLayer {
  id: string;
  type: 'solid25d';
  zIndex: number;
  screenSpace: boolean;
  transform: EvaluatedTransform;
  solid: ConvexSolidKind;
  size: number;
  heightRatio: number;
  rotX: number;
  rotY: number;
  rotZ: number;
  focalLength: number;
  baseColor: string;
  edgeColor: string;
  lightDir: [number, number, number];
}

export interface EvaluatedRigLayer {
  id: string;
  type: 'rig';
  zIndex: number;
  screenSpace: boolean;
  transform: EvaluatedTransform;
  scale: number;
  strokeColor: string;
  accentColor: string;
  lineWidth: number;
  pose: RigJointAngles;
  props: RigPropSpec[];
}

export interface EvaluatedSplitCompareLayer {
  id: string;
  type: 'splitCompare';
  zIndex: number;
  screenSpace: boolean;
  transform: EvaluatedTransform;
  width: number;
  height: number;
  splitRatio: number;
  leftTitle: string;
  leftBadge: string;
  leftColor: string;
  leftBg: string;
  rightTitle: string;
  rightBadge: string;
  rightColor: string;
  rightBg: string;
  revealProgress: number;
  bars: SplitCompareBarSpec[];
}

export interface EvaluatedCounterLayer {
  id: string;
  type: 'counter';
  zIndex: number;
  screenSpace: boolean;
  transform: EvaluatedTransform;
  value: number;
  formatted: string;
  color: string;
  fontSize: number;
  fontFamily: StudioFontFamily;
  fontWeight: 400 | 600 | 700;
  label?: string;
  scale: number;
}

export interface EvaluatedCalloutLayer {
  id: string;
  type: 'callout';
  zIndex: number;
  screenSpace: boolean;
  transform: EvaluatedTransform;
  targetX: number;
  targetY: number;
  labelX: number;
  labelY: number;
  text: string;
  color: string;
  elbowStyle: 'angled' | 'straight';
  drawProgress: number;
  time: number;
}

export interface EvaluatedFxLayer {
  id: string;
  type: 'fx';
  zIndex: number;
  screenSpace: boolean;
  transform: EvaluatedTransform;
  variant: FxLayerSpec['variant'];
  x: number;
  y: number;
  radius: number;
  color: string;
  progress: number;
  sceneTime: number;
  seed: number;
  count: number;
}

export interface EvaluatedContainerLayer {
  id: string;
  type: 'group' | 'stack';
  zIndex: number;
  screenSpace: boolean;
  transform: EvaluatedTransform;
  width: number;
  height: number;
  clip: boolean | { radius?: number };
  children: EvaluatedLayer[];
}

export interface EvaluatedBounds {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface EvaluatedImageLayer {
  id: string;
  type: 'image';
  zIndex: number;
  screenSpace: boolean;
  transform: EvaluatedTransform;
  assetId: string;
  width: number;
  height: number;
  fit: ImageFitMode;
  cornerRadius: number;
}

type EvaluatedLayerNode =
  | EvaluatedContainerLayer
  | EvaluatedBackgroundLayer
  | EvaluatedShapeLayer
  | EvaluatedTextLayer
  | EvaluatedPlane25DLayer
  | EvaluatedSolid25DLayer
  | EvaluatedRigLayer
  | EvaluatedSplitCompareLayer
  | EvaluatedCounterLayer
  | EvaluatedCalloutLayer
  | EvaluatedFxLayer
  | EvaluatedMockupLayer
  | EvaluatedCodeBlockLayer
  | EvaluatedSpeechBubbleLayer
  | EvaluatedGaugeLayer
  | EvaluatedImageLayer;

export type EvaluatedLayer = EvaluatedLayerNode & EvaluatedLayerStyle & { bounds?: EvaluatedBounds };

export interface EvaluatedCamera {
  x: number;
  y: number;
  zoom: number;
  rotation: number;
  tiltDeg: number;
  shakeX: number;
  shakeY: number;
}

export interface EvaluatedTransition {
  outgoing: EvaluatedFrame;
  progress: number;
  type: TransitionType;
}

export interface EvaluatedFrame {
  schemaVersion: number;
  sceneId: string;
  width: number;
  height: number;
  fps: number;
  duration: number;
  time: number;
  frameIndex: number;
  sceneTime?: number;
  seed: number;
  theme?: ThemeId;
  camera: EvaluatedCamera;
  layers: EvaluatedLayer[];
  transition?: EvaluatedTransition;
}

function evalTransform(
  layer: Exclude<LayerSpec, GroupLayerSpec | StackLayerSpec>,
  t: number,
): EvaluatedTransform {
  const tr = layer.transform;
  return {
    x: evalAnimatable(tr?.x, t, 0),
    y: evalAnimatable(tr?.y, t, 0),
    scaleX: evalAnimatable(tr?.scaleX, t, 1),
    scaleY: evalAnimatable(tr?.scaleY, t, 1),
    rotation: evalAnimatable(tr?.rotation, t, 0),
    opacity: clamp(evalAnimatable(tr?.opacity, t, 1), 0, 1),
  };
}

export function formatCounterValue(value: number, spec: Pick<CounterLayerSpec, 'decimals' | 'prefix' | 'suffix'>): string {
  const decimals = clamp(Math.round(spec.decimals), 0, 6);
  return `${spec.prefix ?? ''}${value.toFixed(decimals)}${spec.suffix ?? ''}`;
}

function scaleAnimatable(spec: AnimatableNumber, scale: number, offset = 0): AnimatableNumber {
  if (typeof spec === 'number') return spec * scale + offset;
  if (Array.isArray(spec)) return spec.map((keyframe) => ({ ...keyframe, value: keyframe.value * scale + offset }));
  if (spec.kind === 'wave') return { ...spec, base: spec.base * scale + offset, amplitude: spec.amplitude * scale };
  return { ...spec, from: spec.from * scale + offset, to: spec.to * scale + offset };
}

interface ContainerContext {
  width: number;
  height: number;
  centeredOrigin: boolean;
}

function normalizeGroupedChild(
  layer: LayerSpec,
  boxWidth: number,
  boxHeight: number,
  centeredOrigin: boolean,
): LayerSpec {
  if (layer.type === 'group' || layer.type === 'stack') return layer;
  const scaleSize = (value: AnimatableNumber | undefined, axis: number) =>
    value === undefined ? undefined : scaleAnimatable(value, axis);
  const scalePos = (value: AnimatableNumber | undefined, axis: number) =>
    value === undefined
      ? undefined
      : scaleAnimatable(value, axis, centeredOrigin ? -axis * 0.5 : 0);
  const mapCoord = (value: number, axis: number) =>
    centeredOrigin ? (value - 0.5) * axis : value * axis;
  const minBox = Math.min(boxWidth, boxHeight);
  const transform = layer.transform
    ? {
        ...layer.transform,
        x: scalePos(layer.transform.x, boxWidth),
        y: scalePos(layer.transform.y, boxHeight),
      }
    : undefined;
  switch (layer.type) {
    case 'shape':
      return {
        ...layer,
        transform,
        width: scaleSize(layer.width, boxWidth),
        height: scaleSize(layer.height, boxHeight),
        radius: scaleSize(layer.radius, minBox),
        x2: scaleSize(layer.x2, boxWidth),
        y2: scaleSize(layer.y2, boxHeight),
        wave: layer.wave ? {
          ...layer.wave,
          length: layer.wave.length * boxWidth,
          amplitude: scaleSize(layer.wave.amplitude, boxHeight)!,
        } : undefined,
        orbit: layer.orbit ? {
          ...layer.orbit,
          rx: layer.orbit.rx * boxWidth,
          ry: layer.orbit.ry * boxHeight,
          dotRadius: layer.orbit.dotRadius * minBox,
        } : undefined,
      };
    case 'text':
      return { ...layer, transform, maxWidth: layer.maxWidth * boxWidth };
    case 'plane25d':
      return { ...layer, transform, width: layer.width * boxWidth, height: layer.height * boxHeight };
    case 'solid25d':
      return { ...layer, transform, size: scaleAnimatable(layer.size, minBox) };
    case 'rig':
      return { ...layer, transform };
    case 'splitCompare':
      return { ...layer, transform, width: layer.width * boxWidth, height: layer.height * boxHeight };
    case 'mockup':
    case 'code_block':
    case 'speech_bubble':
    case 'gauge':
    case 'image':
      return { ...layer, transform };
    case 'counter':
      return { ...layer, transform };
    case 'callout':
      return {
        ...layer,
        transform,
        targetX: mapCoord(layer.targetX, boxWidth),
        targetY: mapCoord(layer.targetY, boxHeight),
        labelX: mapCoord(layer.labelX, boxWidth),
        labelY: mapCoord(layer.labelY, boxHeight),
      };
    case 'fx':
      return {
        ...layer,
        transform,
        x: mapCoord(layer.x, boxWidth),
        y: mapCoord(layer.y, boxHeight),
        radius: layer.radius * minBox,
      };
    default:
      throw new Error('Unsupported grouped layer type');
  }
}

function evaluateLayerInternal(
  layer: LayerSpec,
  t: number,
  docSeed: number,
  stageWidth: number,
  stageHeight: number,
  inheritedOpacity = 1,
  containerCtx: ContainerContext = { width: stageWidth, height: stageHeight, centeredOrigin: false },
): EvaluatedLayer {
  if (layer.type === 'group' || layer.type === 'stack') {
    const container = layer as GroupLayerSpec | StackLayerSpec;
    const childLocalT = t - (layer.type === 'group' ? (container as GroupLayerSpec).timeOffset ?? 0 : 0);
    if (childLocalT < 0) {
      return {
        id: layer.id,
        type: layer.type,
        zIndex: layer.zIndex ?? 0,
        screenSpace: layer.screenSpace ?? false,
        transform: { x: 0, y: 0, scaleX: 1, scaleY: 1, rotation: 0, opacity: 0 },
        width: 0,
        height: 0,
        clip: container.clip ?? false,
        children: [],
      };
    }
    const refW = containerCtx.width;
    const refH = containerCtx.height;
    const containerW = (layer.type === 'stack' ? layer.width : layer.width ?? 1) * refW;
    const containerH = (layer.type === 'stack' ? layer.height : layer.height ?? 1) * refH;
    const stackSlots = layer.type === 'stack'
      ? computeStackSlots(layer, refW, refH)
      : [];
    const childContainerCtx: ContainerContext = layer.type === 'group'
      ? { width: containerW, height: containerH, centeredOrigin: true }
      : { width: refW, height: refH, centeredOrigin: false };
    const nextOpacity = inheritedOpacity * (container.opacity === undefined ? 1 : evalAnimatable(container.opacity, t, 1));
    const childLayers = layer.children.map((child, index) => {
      const slot = stackSlots[index];
      let prepared = normalizeGroupedChild(
        child,
        childContainerCtx.width,
        childContainerCtx.height,
        childContainerCtx.centeredOrigin,
      );
      const childTransform = 'transform' in child ? child.transform ?? {} : {};
      if (layer.type === 'stack' && slot) {
        const tx = 'transform' in prepared ? prepared.transform ?? {} : {};
        if (child.type === 'group') {
          prepared = {
            ...child,
            x: scaleAnimatable(child.x, 1, slot.x / refW),
            y: scaleAnimatable(child.y, 1, slot.y / refH),
          };
        } else if (child.type === 'stack') {
          prepared = {
            ...child,
            x: child.x + slot.x / refW,
            y: child.y + slot.y / refH,
          };
        } else {
          prepared = {
            ...prepared,
            transform: {
              ...tx,
              x: scaleAnimatable(childTransform.x ?? 0, refW, slot.x),
              y: scaleAnimatable(childTransform.y ?? 0, refH, slot.y),
            },
          } as LayerSpec;
        }
      } else if ('transform' in prepared && prepared.transform && !(layer.type === 'stack')) {
        prepared = {
          ...prepared,
          transform: {
            ...prepared.transform,
          },
        } as LayerSpec;
      }
      if (child.visible === false) return null;
      const childStart = child.startTime ?? 0;
      const childEnd = child.endTime ?? Number.POSITIVE_INFINITY;
      if (childLocalT < childStart || childLocalT > childEnd) return null;
      return evaluateLayer(
        prepared,
        childLocalT,
        docSeed,
        stageWidth,
        stageHeight,
        nextOpacity,
        childContainerCtx,
      );
    }).filter((child): child is EvaluatedLayer => child !== null && child.transform.opacity > 0.001);
    const rawX = layer.type === 'group' ? evalAnimatable(layer.x, t, containerCtx.centeredOrigin ? 0.5 : 0) : layer.x;
    const rawY = layer.type === 'group' ? evalAnimatable(layer.y, t, containerCtx.centeredOrigin ? 0.5 : 0) : layer.y;
    const transform: EvaluatedTransform = {
      x: containerCtx.centeredOrigin ? (rawX - 0.5) * refW : rawX * refW,
      y: containerCtx.centeredOrigin ? (rawY - 0.5) * refH : rawY * refH,
      scaleX: layer.type === 'group' ? evalAnimatable(layer.scale, t, 1) : 1,
      scaleY: layer.type === 'group' ? evalAnimatable(layer.scale, t, 1) : 1,
      rotation: layer.type === 'group' ? (evalAnimatable(layer.rotation, t, 0) * Math.PI) / 180 : 0,
      opacity: 1,
    };
    return {
      id: layer.id,
      type: layer.type,
      zIndex: layer.zIndex ?? 0,
      screenSpace: layer.screenSpace ?? false,
      transform,
      width: containerW,
      height: containerH,
      clip: container.clip ?? false,
      children: childLayers,
    };
  }

  const transform = evalTransform(layer, t);
  transform.opacity *= inheritedOpacity;
  const zIndex = layer.zIndex ?? 0;

  switch (layer.type) {
    case 'background': {
      const bg = layer as BackgroundLayerSpec;
      return {
        id: bg.id,
        type: 'background',
        zIndex,
        screenSpace: bg.screenSpace ?? false,
        transform,
        style: bg.style,
        colors: [...bg.colors],
        angleDeg: bg.angleDeg ?? 180,
        parallax: bg.parallax ?? 0,
        ...(['speed_lines', 'gradient_mesh'].includes(bg.style) ? { seed: docSeed } : {}),
        grid: bg.grid
          ? {
              enabled: bg.grid.enabled,
              spacing: bg.grid.spacing,
              color: bg.grid.color,
              lineWidth: bg.grid.lineWidth ?? 1,
              dotRadius: bg.grid.dotRadius ?? 0,
              scrollOffsetY: (bg.grid.scrollSpeedY ?? 0) * t,
            }
          : undefined,
      };
    }
    case 'shape': {
      const sh = layer as ShapeLayerSpec;
      return {
        id: sh.id,
        type: 'shape',
        zIndex,
        screenSpace: sh.screenSpace ?? false,
        transform,
        shape: sh.shape,
        width: evalAnimatable(sh.width, t, 120),
        height: evalAnimatable(sh.height, t, 120),
        radius: evalAnimatable(sh.radius, t, 60),
        cornerRadius: sh.cornerRadius ?? 0,
        sides: sh.sides ?? 6,
        fill: sh.fill,
        stroke: sh.stroke,
        lineWidth: sh.lineWidth ?? 3,
        dash: sh.dash ? [...sh.dash] : undefined,
        dashOffset: (sh.dashSpeed ?? 0) * t,
        x2: evalAnimatable(sh.x2, t, 100),
        y2: evalAnimatable(sh.y2, t, 0),
        wave: sh.wave
          ? {
              length: sh.wave.length,
              amplitude: evalAnimatable(sh.wave.amplitude, t, 40),
              cycles: sh.wave.cycles,
              phase: t * sh.wave.phaseSpeed,
              samples: sh.wave.samples ?? 96,
              harmonics: sh.wave.harmonics ?? 1,
              ...(sh.wave.mode !== undefined ? { mode: sh.wave.mode } : {}),
              ...(sh.wave.barCount !== undefined ? { barCount: sh.wave.barCount } : {}),
              ...(sh.wave.fillOpacity !== undefined ? { fillOpacity: sh.wave.fillOpacity } : {}),
              ...(sh.wave.mirror !== undefined ? { mirror: sh.wave.mirror } : {}),
            }
          : undefined,
        orbit: sh.orbit
          ? {
              rx: sh.orbit.rx,
              ry: sh.orbit.ry,
              dotCount: sh.orbit.dotCount,
              dotRadius: sh.orbit.dotRadius,
              angleOffset: t * sh.orbit.speed,
              dotColor: sh.orbit.dotColor,
            }
          : undefined,
        startAngle: sh.startAngle ?? 0,
        endAngle: sh.endAngle ?? Math.PI * 2,
        drawProgress: clamp(evalAnimatable(sh.drawProgress, t, 1), 0, 1),
        time: t,
        signalPulses: sh.signalPulses ? { ...sh.signalPulses } : undefined,
        path: sh.path
          ? {
              viewBox: { ...sh.path.viewBox },
              points: sh.path.points.map((point) => ({ ...point })),
            }
          : undefined,
      };
    }
    case 'text': {
      const tx = layer as TextLayerSpec;
      return {
        id: tx.id,
        type: 'text',
        zIndex,
        screenSpace: tx.screenSpace ?? false,
        transform,
        text: tx.text,
        fontFamily: tx.fontFamily,
        fontSize: tx.fontSize,
        fontWeight: tx.fontWeight ?? 600,
        color: tx.color,
        maxWidth: tx.maxWidth,
        lineHeight: tx.lineHeight ?? 1.24,
        align: tx.align ?? 'start',
        direction: tx.direction ?? 'auto',
        localTime: t - tx.startTime,
        sceneTime: t,
        revealStart: tx.revealStart ?? tx.startTime,
        revealDuration: tx.revealDuration ?? 0.45,
        lineStagger: tx.lineStagger ?? 0.08,
        backdropColor: tx.backdropColor,
        backdropPadding: tx.backdropPadding ?? 16,
        backdropRadius: tx.backdropRadius ?? 12,
      };
    }
    case 'plane25d': {
      const pl = layer as Plane25DLayerSpec;
      return {
        id: pl.id,
        type: 'plane25d',
        zIndex,
        screenSpace: pl.screenSpace ?? false,
        transform,
        width: pl.width,
        height: pl.height,
        tiltX: evalAnimatable(pl.tiltX, t, 0),
        tiltY: evalAnimatable(pl.tiltY, t, 0),
        yawZ: evalAnimatable(pl.yawZ, t, 0),
        focalLength: pl.focalLength ?? 960,
        fill: pl.fill,
        stroke: pl.stroke,
        gridColor: pl.gridColor,
        gridDivisions: pl.gridDivisions ?? 6,
        accentColor: pl.accentColor ?? '#F59E0B',
        title: pl.title,
        subtitle: pl.subtitle,
        metricValue: pl.metricValue,
        metricUnit: pl.metricUnit,
        waveformPhase: t * (pl.waveformPhaseSpeed ?? 2.4),
      };
    }
    case 'solid25d': {
      const so = layer as Solid25DLayerSpec;
      return {
        id: so.id,
        type: 'solid25d',
        zIndex,
        screenSpace: so.screenSpace ?? false,
        transform,
        solid: so.solid,
        size: evalAnimatable(so.size, t, 140),
        heightRatio: so.heightRatio ?? 1,
        rotX: evalAnimatable(so.rotX, t, 0),
        rotY: evalAnimatable(so.rotY, t, 0),
        rotZ: evalAnimatable(so.rotZ, t, 0),
        focalLength: so.focalLength ?? 900,
        baseColor: so.baseColor,
        edgeColor: so.edgeColor ?? 'rgba(255,255,255,0.28)',
        lightDir: so.lightDir ? [...so.lightDir] as [number, number, number] : [-0.38, -0.52, 0.76],
      };
    }
    case 'rig': {
      const rg = layer as RigLayerSpec;
      return {
        id: rg.id,
        type: 'rig',
        zIndex,
        screenSpace: rg.screenSpace ?? false,
        transform,
        scale: evalAnimatable(rg.scale, t, 1),
        strokeColor: rg.strokeColor,
        accentColor: rg.accentColor,
        lineWidth: rg.lineWidth ?? 12,
        pose: {
          torsoLean: evalAnimatable(rg.pose.torsoLean, t, 0),
          headTilt: evalAnimatable(rg.pose.headTilt, t, 0),
          shoulderL: evalAnimatable(rg.pose.shoulderL, t, 0.35),
          elbowL: evalAnimatable(rg.pose.elbowL, t, -0.35),
          shoulderR: evalAnimatable(rg.pose.shoulderR, t, -0.35),
          elbowR: evalAnimatable(rg.pose.elbowR, t, 0.35),
          hipL: evalAnimatable(rg.pose.hipL, t, 0.16),
          kneeL: evalAnimatable(rg.pose.kneeL, t, 0.05),
          hipR: evalAnimatable(rg.pose.hipR, t, -0.16),
          kneeR: evalAnimatable(rg.pose.kneeR, t, -0.05),
          squashY: evalAnimatable(rg.pose.squashY, t, 1),
        },
        props: rg.props ? rg.props.map((p) => ({ ...p })) : [],
      };
    }
    case 'splitCompare': {
      const sc = layer as SplitCompareLayerSpec;
      return {
        id: sc.id,
        type: 'splitCompare',
        zIndex,
        screenSpace: sc.screenSpace ?? false,
        transform,
        width: sc.width,
        height: sc.height,
        splitRatio: clamp(evalAnimatable(sc.splitRatio, t, 0.5), 0.15, 0.85),
        leftTitle: sc.leftTitle,
        leftBadge: sc.leftBadge,
        leftColor: sc.leftColor,
        leftBg: sc.leftBg,
        rightTitle: sc.rightTitle,
        rightBadge: sc.rightBadge,
        rightColor: sc.rightColor,
        rightBg: sc.rightBg,
        revealProgress: clamp(evalAnimatable(sc.revealProgress, t, 1), 0, 1),
        bars: sc.bars.map((b) => ({ ...b })),
      };
    }
    case 'counter': {
      const counter = layer as CounterLayerSpec;
      const rawProgress =
        counter.durationSec <= 0
          ? Number(t >= counter.startSec)
          : clamp((t - counter.startSec) / counter.durationSec, 0, 1);
      const progress = applyEasing(counter.ease ?? 'easeOutQuart', rawProgress);
      const value = lerp(counter.from, counter.to, progress);
      const afterEnd = Math.max(0, t - counter.startSec - counter.durationSec);
      const scale =
        afterEnd > 0
          ? 1 + 0.12 * Math.exp(-afterEnd * 16) * Math.sin(afterEnd * 38)
          : 1;
      return {
        id: counter.id,
        type: 'counter',
        zIndex,
        screenSpace: counter.screenSpace ?? false,
        transform,
        value,
        formatted: formatCounterValue(value, counter),
        color: counter.color,
        fontSize: counter.fontSize,
        fontFamily: counter.fontFamily ?? 'Space Grotesk',
        fontWeight: counter.fontWeight ?? 700,
        label: counter.label,
        scale,
      };
    }
    case 'callout': {
      const callout = layer as CalloutLayerSpec;
      return {
        id: callout.id,
        type: 'callout',
        zIndex,
        screenSpace: callout.screenSpace ?? false,
        transform,
        targetX: callout.targetX,
        targetY: callout.targetY,
        labelX: callout.labelX,
        labelY: callout.labelY,
        text: callout.text,
        color: callout.color,
        elbowStyle: callout.elbowStyle ?? 'angled',
        drawProgress: clamp(evalAnimatable(callout.drawProgress, t, 1), 0, 1),
        time: t,
      };
    }
    case 'fx': {
      const fx = layer as FxLayerSpec;
      const progress = clamp((t - fx.startSec) / fx.durationSec, 0, 1);
      return {
        id: fx.id,
        type: 'fx',
        zIndex,
        screenSpace: fx.screenSpace ?? false,
        transform,
        variant: fx.variant,
        x: fx.x,
        y: fx.y,
        radius: fx.radius,
        color: fx.color,
        progress,
        sceneTime: t,
        seed: (docSeed + (fx.seedOffset ?? 0)) | 0,
        count: Math.max(1, Math.min(64, Math.round(fx.count ?? 8))),
      };
    }
    case 'mockup': {
      const mockup = layer as MockupLayerSpec;
      return {
        id: mockup.id,
        type: 'mockup',
        zIndex,
        screenSpace: mockup.screenSpace ?? false,
        transform,
        width: mockup.width * containerCtx.width,
        height: mockup.height * containerCtx.height,
        device: mockup.device ?? 'card',
        title: mockup.title,
        url: mockup.url,
        chromeColor: mockup.chromeColor ?? '#252A35',
        screenColor: mockup.screenColor ?? '#10141C',
        borderColor: mockup.borderColor ?? '#697386',
        cornerRadius: (mockup.cornerRadius ?? 0.018) * Math.min(containerCtx.width, containerCtx.height),
      };
    }
    case 'code_block': {
      const code = layer as CodeBlockLayerSpec;
      return {
        id: code.id,
        type: 'code_block',
        zIndex,
        screenSpace: code.screenSpace ?? false,
        transform,
        width: code.width * containerCtx.width,
        height: code.height * containerCtx.height,
        code: code.code,
        language: code.language ?? 'plain',
        highlightLines: code.highlightLines ? [...code.highlightLines] : [],
        lineNumbers: code.lineNumbers ?? false,
        revealProgress: clamp(evalAnimatable(code.revealProgress, t, 1), 0, 1),
      };
    }
    case 'speech_bubble': {
      const bubble = layer as SpeechBubbleLayerSpec;
      return {
        id: bubble.id,
        type: 'speech_bubble',
        zIndex,
        screenSpace: bubble.screenSpace ?? false,
        transform,
        width: bubble.width * containerCtx.width,
        height: bubble.height * containerCtx.height,
        text: bubble.text,
        style: bubble.style ?? 'round',
        tailDirection: bubble.tailDirection ?? 'bottom-left',
        fill: bubble.fill ?? '#FFFCF5',
        stroke: bubble.stroke ?? '#18181B',
        textColor: bubble.textColor ?? '#18181B',
        revealProgress: clamp(evalAnimatable(bubble.revealProgress, t, 1), 0, 1),
      };
    }
    case 'gauge': {
      const gauge = layer as GaugeLayerSpec;
      return {
        id: gauge.id,
        type: 'gauge',
        zIndex,
        screenSpace: gauge.screenSpace ?? false,
        transform,
        width: gauge.width * containerCtx.width,
        height: gauge.height * containerCtx.height,
        variant: gauge.variant ?? 'arc',
        value: evalAnimatable(gauge.value, t, 0),
        min: gauge.min ?? 0,
        max: gauge.max ?? 100,
        label: gauge.label,
        unit: gauge.unit,
        trackColor: gauge.trackColor ?? 'rgba(255,255,255,0.16)',
        fillColor: gauge.fillColor ?? '#38BDF8',
        thresholds: gauge.thresholds ? gauge.thresholds.map((threshold) => ({ ...threshold })) : [],
      };
    }
    case 'image': {
      const img = layer as ImageLayerSpec;
      return {
        id: img.id,
        type: 'image',
        zIndex,
        screenSpace: img.screenSpace ?? false,
        transform,
        assetId: img.assetId,
        width: img.width * containerCtx.width,
        height: img.height * containerCtx.height,
        fit: img.fit ?? 'contain',
        cornerRadius: (img.cornerRadius ?? 0) * Math.min(containerCtx.width, containerCtx.height),
      };
    }
    default:
      throw new Error('Unsupported layer type');
  }
}

function evaluateLayer(
  layer: LayerSpec,
  t: number,
  docSeed: number,
  stageWidth: number,
  stageHeight: number,
  inheritedOpacity = 1,
  containerCtx: ContainerContext = { width: stageWidth, height: stageHeight, centeredOrigin: false },
): EvaluatedLayer {
  const evaluated = evaluateLayerInternal(
    layer,
    t,
    docSeed,
    stageWidth,
    stageHeight,
    inheritedOpacity,
    containerCtx,
  );
  const stageScale = Math.min(stageWidth, stageHeight);
  if (layer.shadow) {
    evaluated.shadow = {
      ...layer.shadow,
      blur: layer.shadow.blur * stageScale,
      offsetX: (layer.shadow.offsetX ?? 0) * stageScale,
      offsetY: (layer.shadow.offsetY ?? 0) * stageScale,
    };
  }
  if (layer.strokeDash) evaluated.strokeDash = layer.strokeDash.map((value) => value * stageScale);
  if (layer.fillGradient) {
    evaluated.fillGradient = {
      ...layer.fillGradient,
      stops: layer.fillGradient.stops.map((stop) => ({ ...stop })),
    };
  }
  return evaluated;
}

/**
 * Deterministically evaluates a SceneDocument at time t (seconds).
 * Pure function: no hidden state, no Math.random(), no wall clock reads.
 */
function evalShake(
  shake: NonNullable<SceneDocument['camera']>['shake'],
  time: number,
  seed: number,
): { x: number; y: number } {
  if (!shake || shake.durationSec <= 0) return { x: 0, y: 0 };
  const elapsed = time - shake.startSec;
  if (elapsed < 0 || elapsed >= shake.durationSec) return { x: 0, y: 0 };
  const frequency = Math.max(0.1, shake.freq ?? 24);
  const position = elapsed * frequency;
  const index = Math.floor(position);
  const local = position - index;
  const smoothLocal = applyEasing('easeInOutCubic', local);
  const x = lerp(hash01(seed, index * 2) * 2 - 1, hash01(seed, (index + 1) * 2) * 2 - 1, smoothLocal);
  const y = lerp(hash01(seed, index * 2 + 1) * 2 - 1, hash01(seed, (index + 1) * 2 + 1) * 2 - 1, smoothLocal);
  const decay = 1 - applyEasing('easeInOutCubic', elapsed / shake.durationSec);
  return { x: x * shake.amp * decay, y: y * shake.amp * decay };
}

interface BoundsParent {
  x: number;
  y: number;
  scaleX: number;
  scaleY: number;
  rotation: number;
}

function localHull(layer: EvaluatedLayer, stageWidth: number, stageHeight: number): Array<{ x: number; y: number }> {
  if (layer.type === 'background') {
    return [
      { x: -stageWidth / 2, y: -stageHeight / 2 },
      { x: stageWidth / 2, y: -stageHeight / 2 },
      { x: stageWidth / 2, y: stageHeight / 2 },
      { x: -stageWidth / 2, y: stageHeight / 2 },
    ];
  }
  if (layer.type === 'callout') {
    return [
      { x: layer.targetX, y: layer.targetY },
      { x: layer.labelX - 100, y: layer.labelY - 32 },
      { x: layer.labelX + 100, y: layer.labelY + 32 },
    ];
  }
  if (layer.type === 'plane25d') {
    const projection = projectTiltedPlane({
      width: layer.width,
      height: layer.height,
      tiltX: layer.tiltX,
      tiltY: layer.tiltY,
      yawZ: layer.yawZ,
      focalLength: layer.focalLength,
      divisions: layer.gridDivisions,
    });
    return projection.corners;
  }
  if (layer.type === 'solid25d') {
    const projection = projectConvexSolid({
      solid: layer.solid,
      size: layer.size,
      heightRatio: layer.heightRatio,
      rotX: layer.rotX,
      rotY: layer.rotY,
      rotZ: layer.rotZ,
      focalLength: layer.focalLength,
      lightDir: layer.lightDir,
    });
    return projection.faces.flatMap((face) => face.points);
  }
  if (layer.type === 'group' || layer.type === 'stack') {
    return [
      { x: -layer.width / 2, y: -layer.height / 2 },
      { x: layer.width / 2, y: -layer.height / 2 },
      { x: layer.width / 2, y: layer.height / 2 },
      { x: -layer.width / 2, y: layer.height / 2 },
    ];
  }
  let width = 0;
  let height = 0;
  if (layer.type === 'shape') {
    if (layer.shape === 'line' || layer.shape === 'arrow') {
      const pad = layer.lineWidth;
      return [
        { x: -pad, y: -pad },
        { x: pad, y: -pad },
        { x: pad, y: pad },
        { x: -pad, y: pad },
        { x: layer.x2 - pad, y: layer.y2 - pad },
        { x: layer.x2 + pad, y: layer.y2 - pad },
        { x: layer.x2 + pad, y: layer.y2 + pad },
        { x: layer.x2 - pad, y: layer.y2 + pad },
      ];
    }
    if (layer.shape === 'wave') {
      width = layer.wave?.length ?? 0;
      height = (layer.wave?.amplitude ?? 0) * 2;
    } else {
      width = layer.shape === 'circle' || layer.shape === 'ring' || layer.shape === 'polygon' || layer.shape === 'orbit'
        ? layer.radius * 2
        : layer.width;
      height = layer.shape === 'circle' || layer.shape === 'ring' || layer.shape === 'polygon' || layer.shape === 'orbit'
        ? layer.radius * 2
        : layer.height;
    }
  } else if (layer.type === 'text') {
    width = layer.maxWidth;
    height = Math.max(layer.fontSize, layer.text.split('\n').length * layer.fontSize * layer.lineHeight);
  } else if (layer.type === 'splitCompare') {
    width = layer.width;
    height = layer.height;
  } else if (layer.type === 'rig') {
    width = 240 * layer.scale;
    height = 320 * layer.scale;
  } else if (layer.type === 'counter') {
    width = Math.max(layer.fontSize, layer.formatted.length * layer.fontSize * 0.62);
    height = layer.fontSize * 1.4;
  } else if (layer.type === 'fx') {
    width = layer.radius * 2;
    height = layer.radius * 2;
  } else if (layer.type === 'mockup' || layer.type === 'code_block' ||
      layer.type === 'speech_bubble' || layer.type === 'gauge' || layer.type === 'image') {
    width = layer.width;
    height = layer.height;
  }
  return [
    { x: -width / 2, y: -height / 2 },
    { x: width / 2, y: -height / 2 },
    { x: width / 2, y: height / 2 },
    { x: -width / 2, y: height / 2 },
  ];
}

function addWorldBounds(
  layer: EvaluatedLayer,
  stageWidth: number,
  stageHeight: number,
  parent: BoundsParent = { x: 0, y: 0, scaleX: 1, scaleY: 1, rotation: 0 },
): void {
  const { transform } = layer;
  const localTransform = layer.type === 'callout'
    ? { ...transform, x: 0, y: 0, scaleX: 1, scaleY: 1, rotation: 0 }
    : layer.type === 'fx'
      ? { ...transform, x: layer.x, y: layer.y, scaleX: 1, scaleY: 1, rotation: 0 }
      : layer.type === 'background'
        ? { ...transform, x: 0, y: 0, scaleX: 1, scaleY: 1, rotation: 0 }
        : transform;
  const cos = Math.cos(parent.rotation);
  const sin = Math.sin(parent.rotation);
  const centerX = parent.x + (localTransform.x * parent.scaleX * cos - localTransform.y * parent.scaleY * sin);
  const centerY = parent.y + (localTransform.x * parent.scaleX * sin + localTransform.y * parent.scaleY * cos);
  const scaleX = parent.scaleX * localTransform.scaleX;
  const scaleY = parent.scaleY * localTransform.scaleY;
  const rotation = parent.rotation + localTransform.rotation;
  const rc = Math.cos(rotation);
  const rs = Math.sin(rotation);
  const points = localHull(layer, stageWidth, stageHeight).map((point) => {
    const x = point.x * scaleX;
    const y = point.y * scaleY;
    return { x: centerX + x * rc - y * rs, y: centerY + x * rs + y * rc };
  });
  const minX = Math.min(...points.map((point) => point.x));
  const minY = Math.min(...points.map((point) => point.y));
  const maxX = Math.max(...points.map((point) => point.x));
  const maxY = Math.max(...points.map((point) => point.y));
  layer.bounds = {
    x: minX / stageWidth,
    y: minY / stageHeight,
    width: (maxX - minX) / stageWidth,
    height: (maxY - minY) / stageHeight,
  };
  if (layer.type === 'group' || layer.type === 'stack') {
    const childParent = { x: centerX, y: centerY, scaleX, scaleY, rotation };
    layer.children.forEach((child) => addWorldBounds(child, stageWidth, stageHeight, childParent));
  }
}

function evalSingleSceneAt(
  doc: SceneDocument,
  rawTime: number,
  previousScene?: SceneDocument,
): EvaluatedFrame {
  const duration = doc.duration ?? 0;
  const time = clamp(Number.isFinite(rawTime) ? rawTime : 0, 0, duration);
  const frameIndex = Math.round(time * doc.fps);
  const shake = evalShake(doc.camera?.shake, time, doc.seed);
  const tiltDeg = evalAnimatable(doc.camera?.tiltDeg, time, 0);

  const camera: EvaluatedCamera = {
    x: evalAnimatable(doc.camera?.x, time, 0) + shake.x,
    y: evalAnimatable(doc.camera?.y, time, 0) + shake.y,
    zoom: Math.max(0.1, evalAnimatable(doc.camera?.zoom, time, 1)),
    rotation: evalAnimatable(doc.camera?.rotation, time, 0) + (tiltDeg * Math.PI) / 180,
    tiltDeg,
    shakeX: shake.x,
    shakeY: shake.y,
  };

  const activeLayers: EvaluatedLayer[] = [];
  const sourceLayers = doc.layers ?? [];
  for (let i = 0; i < sourceLayers.length; i++) {
    const layer = sourceLayers[i];
    if (layer.visible === false || time < (layer.startTime ?? 0) || time > (layer.endTime ?? duration) ||
        (doc.hideCaptionBar && layer.role === 'footer')) {
      continue;
    }
    const evaluated = evaluateLayer(layer, time, doc.seed, doc.width, doc.height);
    if (evaluated.transform.opacity > 0.001) {
      activeLayers.push(evaluated);
    }
  }

  // Stable sort by zIndex
  activeLayers.sort((a, b) => a.zIndex - b.zIndex);
  activeLayers.forEach((layer) => addWorldBounds(layer, doc.width, doc.height));

  const frame: EvaluatedFrame = {
    schemaVersion: hasV2DocumentFeatures(doc) ? SCENE_SCHEMA_VERSION : 1,
    sceneId: doc.id,
    width: doc.width,
    height: doc.height,
    fps: doc.fps,
    duration,
    time,
    frameIndex,
    seed: doc.seed,
    ...(doc.theme !== undefined ? { theme: doc.theme } : {}),
    camera,
    layers: activeLayers,
  };

  if (previousScene && doc.transitionIn && doc.transitionIn.durationSec > 0) {
    const previousDuration = previousScene.duration ?? 0;
    const transitionDuration = Math.min(
      doc.transitionIn.durationSec,
      previousDuration * 0.5,
      duration * 0.5,
    );
    if (transitionDuration > 0 && time < transitionDuration) {
      const progress = applyEasing('easeInOutCubic', time / transitionDuration);
      const outgoingTime = clamp(
        previousDuration - transitionDuration + time,
        0,
        previousDuration,
      );
      return {
        ...frame,
        transition: {
          outgoing: evalSceneAt(previousScene, outgoingTime),
          progress,
          type: doc.transitionIn.type,
        },
      };
    }
  }
  return frame;
}

function documentForScene(doc: SceneDocument, scene: SceneSegment): SceneDocument {
  const theme = scene.theme ?? doc.theme;
  const caption = scene.caption && theme
    ? { ...scene.caption, backdropColor: scene.caption.backdropColor ?? getThemeTokens(theme).caption }
    : scene.caption;
  const background = typeof scene.background === 'string'
    ? {
        id: `${scene.id}-background`,
        type: 'background' as const,
        startTime: 0,
        endTime: scene.duration,
        style: 'solid' as const,
        colors: [scene.background],
      }
    : scene.background;
  const layers = [
    ...(background ? [background] : []),
    ...(scene.header ? [scene.header] : []),
    ...scene.layers,
    ...(caption && !(scene.hideCaptionBar ?? doc.hideCaptionBar) ? [caption] : []),
  ];
  return {
    ...doc,
    id: scene.id,
    duration: scene.duration,
    camera: scene.camera ?? doc.camera,
    transitionIn: scene.transitionIn,
    audioCues: scene.audioCues ?? [],
    theme,
    hideCaptionBar: scene.hideCaptionBar ?? doc.hideCaptionBar,
    layers,
    scenes: undefined,
  };
}

export function getDocumentDuration(doc: SceneDocument): number {
  return doc.scenes?.reduce((total, scene) => total + scene.duration, 0) ?? doc.duration ?? 0;
}

export function evalSceneAt(
  rawDoc: SceneDocument,
  rawTime: number,
  previousScene?: SceneDocument,
): EvaluatedFrame {
  const doc = migrateSceneDocument(rawDoc) as SceneDocument;
  const migratedPrev = previousScene ? (migrateSceneDocument(previousScene) as SceneDocument) : undefined;
  if (!doc.scenes?.length) return evalSingleSceneAt(doc, rawTime, migratedPrev);

  const totalDuration = getDocumentDuration(doc);
  const time = clamp(Number.isFinite(rawTime) ? rawTime : 0, 0, totalDuration);
  let start = 0;
  let sceneIndex = doc.scenes.length - 1;
  for (let i = 0; i < doc.scenes.length; i++) {
    if (time < start + doc.scenes[i].duration || i === doc.scenes.length - 1) {
      sceneIndex = i;
      break;
    }
    start += doc.scenes[i].duration;
  }
  const scene = doc.scenes[sceneIndex];
  const sceneLocalT = clamp(time - start, 0, scene.duration);
  const sceneDoc = documentForScene(doc, scene);
  let frame = evalSingleSceneAt(sceneDoc, sceneLocalT);
  frame = { ...frame, duration: totalDuration, time, frameIndex: Math.round(time * doc.fps), sceneTime: sceneLocalT };

  if (sceneIndex > 0 && scene.transitionIn && scene.transitionIn.type !== 'cut') {
    const previous = doc.scenes[sceneIndex - 1];
    const maxDuration = 0.5 * Math.min(previous.duration, scene.duration);
    const effectiveDuration = clamp(scene.transitionIn.durationSec, 0, maxDuration);
    if (effectiveDuration > 0 && sceneLocalT < effectiveDuration) {
      const outgoing = evalSingleSceneAt(documentForScene(doc, previous), previous.duration);
      frame = {
        ...frame,
        transition: {
          outgoing,
          progress: applyEasing('easeInOutCubic', sceneLocalT / effectiveDuration),
          type: scene.transitionIn.type,
        },
      };
    }
  } else if (sceneIndex === 0 && previousScene) {
    const legacy = evalSingleSceneAt(sceneDoc, sceneLocalT, previousScene);
    frame = { ...legacy, duration: totalDuration, time, frameIndex: Math.round(time * doc.fps), sceneTime: sceneLocalT };
  }
  return frame;
}

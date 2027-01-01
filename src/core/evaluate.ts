/**
 * Pure deterministic scene evaluator: evalSceneAt(doc, t) -> EvaluatedFrame.
 * Produces a complete, JSON-serializable snapshot of all active layers at timestamp t.
 * Zero React or DOM-only dependencies.
 */

import { clamp, evalAnimatable } from './math';
import type {
  BackgroundLayerSpec,
  ConvexSolidKind,
  LayerSpec,
  Plane25DLayerSpec,
  RigLayerSpec,
  RigPropSpec,
  SceneDocument,
  ShapeLayerSpec,
  Solid25DLayerSpec,
  SplitCompareBarSpec,
  SplitCompareLayerSpec,
  StudioFontFamily,
  TextAlignMode,
  TextDirection,
  TextLayerSpec,
} from './schema';
import type { RigJointAngles } from './rig';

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
  transform: EvaluatedTransform;
  style: BackgroundLayerSpec['style'];
  colors: string[];
  angleDeg: number;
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
  };
  orbit?: {
    rx: number;
    ry: number;
    dotCount: number;
    dotRadius: number;
    angleOffset: number;
    dotColor: string;
  };
}

export interface EvaluatedTextLayer {
  id: string;
  type: 'text';
  zIndex: number;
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

export type EvaluatedLayer =
  | EvaluatedBackgroundLayer
  | EvaluatedShapeLayer
  | EvaluatedTextLayer
  | EvaluatedPlane25DLayer
  | EvaluatedSolid25DLayer
  | EvaluatedRigLayer
  | EvaluatedSplitCompareLayer;

export interface EvaluatedCamera {
  x: number;
  y: number;
  zoom: number;
  rotation: number;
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
  seed: number;
  camera: EvaluatedCamera;
  layers: EvaluatedLayer[];
}

function evalTransform(layer: LayerSpec, t: number): EvaluatedTransform {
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

function evaluateLayer(layer: LayerSpec, t: number): EvaluatedLayer {
  const transform = evalTransform(layer, t);
  const zIndex = layer.zIndex ?? 0;

  switch (layer.type) {
    case 'background': {
      const bg = layer as BackgroundLayerSpec;
      return {
        id: bg.id,
        type: 'background',
        zIndex,
        transform,
        style: bg.style,
        colors: [...bg.colors],
        angleDeg: bg.angleDeg ?? 180,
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
      };
    }
    case 'text': {
      const tx = layer as TextLayerSpec;
      return {
        id: tx.id,
        type: 'text',
        zIndex,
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
  }
}

/**
 * Deterministically evaluates a SceneDocument at time t (seconds).
 * Pure function: no hidden state, no Math.random(), no wall clock reads.
 */
export function evalSceneAt(doc: SceneDocument, rawTime: number): EvaluatedFrame {
  const time = clamp(Number.isFinite(rawTime) ? rawTime : 0, 0, doc.duration);
  const frameIndex = Math.round(time * doc.fps);

  const camera: EvaluatedCamera = {
    x: evalAnimatable(doc.camera?.x, time, 0),
    y: evalAnimatable(doc.camera?.y, time, 0),
    zoom: Math.max(0.1, evalAnimatable(doc.camera?.zoom, time, 1)),
    rotation: evalAnimatable(doc.camera?.rotation, time, 0),
  };

  const activeLayers: EvaluatedLayer[] = [];
  for (let i = 0; i < doc.layers.length; i++) {
    const layer = doc.layers[i];
    if (time < layer.startTime || time > layer.endTime) {
      continue;
    }
    const evaluated = evaluateLayer(layer, time);
    if (evaluated.transform.opacity > 0.001) {
      activeLayers.push(evaluated);
    }
  }

  // Stable sort by zIndex
  activeLayers.sort((a, b) => a.zIndex - b.zIndex);

  return {
    schemaVersion: doc.schemaVersion,
    sceneId: doc.id,
    width: doc.width,
    height: doc.height,
    fps: doc.fps,
    duration: doc.duration,
    time,
    frameIndex,
    seed: doc.seed,
    camera,
    layers: activeLayers,
  };
}

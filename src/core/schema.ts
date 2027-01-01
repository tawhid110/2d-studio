/**
 * Versioned SceneDocument Intermediate Representation (IR) and runtime validator.
 * Zero React or DOM-only dependencies.
 */

export const SCENE_SCHEMA_VERSION = 1 as const;

export type AspectPreset = '9:16' | '16:9';

export type EasingName =
  | 'linear'
  | 'easeInQuad'
  | 'easeOutQuad'
  | 'easeInOutCubic'
  | 'easeOutQuart'
  | 'easeOutExpo'
  | 'easeInOutQuint'
  | 'easeOutBack';

export interface SpringConfig {
  stiffness: number;
  damping: number;
  mass?: number;
  initialVelocity?: number;
}

export interface Keyframe {
  t: number;
  value: number;
  easing?: EasingName;
  spring?: SpringConfig;
}

export interface WaveMotion {
  kind: 'wave';
  base: number;
  amplitude: number;
  frequency: number;
  phase?: number;
}

export interface SpringTrigger {
  kind: 'spring';
  from: number;
  to: number;
  startTime: number;
  spring: SpringConfig;
}

export type AnimatableNumber = number | Keyframe[] | WaveMotion | SpringTrigger;

export interface Vec2Anim {
  x: AnimatableNumber;
  y: AnimatableNumber;
}

export interface TransformSpec {
  x?: AnimatableNumber;
  y?: AnimatableNumber;
  scaleX?: AnimatableNumber;
  scaleY?: AnimatableNumber;
  rotation?: AnimatableNumber; // radians
  opacity?: AnimatableNumber;
}

export interface LayerBase {
  id: string;
  name?: string;
  startTime: number;
  endTime: number;
  zIndex?: number;
  transform?: TransformSpec;
}

export interface BackgroundLayerSpec extends LayerBase {
  type: 'background';
  style: 'solid' | 'linearGradient' | 'radialGradient';
  colors: string[];
  angleDeg?: number;
  grid?: {
    enabled: boolean;
    spacing: number;
    color: string;
    lineWidth?: number;
    dotRadius?: number;
    scrollSpeedY?: number;
  };
}

export type ShapeKind =
  | 'rect'
  | 'circle'
  | 'ring'
  | 'line'
  | 'wave'
  | 'polygon'
  | 'orbit';

export interface ShapeLayerSpec extends LayerBase {
  type: 'shape';
  shape: ShapeKind;
  width?: AnimatableNumber;
  height?: AnimatableNumber;
  radius?: AnimatableNumber;
  cornerRadius?: number;
  sides?: number;
  fill?: string;
  stroke?: string;
  lineWidth?: number;
  dash?: number[];
  dashSpeed?: number;
  /** Used for shape === 'wave' */
  wave?: {
    length: number;
    amplitude: AnimatableNumber;
    cycles: number;
    phaseSpeed: number;
    samples?: number;
    harmonics?: number;
  };
  /** Used for shape === 'line' */
  x2?: AnimatableNumber;
  y2?: AnimatableNumber;
  /** Used for shape === 'orbit' */
  orbit?: {
    rx: number;
    ry: number;
    dotCount: number;
    dotRadius: number;
    speed: number;
    dotColor: string;
  };
}

export type StudioFontFamily =
  | 'Space Grotesk'
  | 'Inter'
  | 'Noto Sans Bengali';

export type TextDirection = 'ltr' | 'rtl' | 'auto';
export type TextAlignMode = 'left' | 'center' | 'right' | 'start' | 'end';

export interface TextLayerSpec extends LayerBase {
  type: 'text';
  text: string;
  fontFamily: StudioFontFamily;
  fontSize: number;
  fontWeight?: 400 | 600 | 700;
  color: string;
  maxWidth: number;
  lineHeight?: number;
  align?: TextAlignMode;
  direction?: TextDirection;
  revealStart?: number;
  revealDuration?: number;
  lineStagger?: number;
  backdropColor?: string;
  backdropPadding?: number;
  backdropRadius?: number;
}

export interface Plane25DLayerSpec extends LayerBase {
  type: 'plane25d';
  width: number;
  height: number;
  tiltX: AnimatableNumber; // radians
  tiltY: AnimatableNumber; // radians
  yawZ?: AnimatableNumber; // radians
  focalLength?: number;
  fill: string;
  stroke: string;
  gridColor?: string;
  gridDivisions?: number;
  accentColor?: string;
  title?: string;
  subtitle?: string;
  metricValue?: string;
  metricUnit?: string;
  waveformPhaseSpeed?: number;
}

export type ConvexSolidKind = 'box' | 'prism' | 'octahedron' | 'frustum';

export interface Solid25DLayerSpec extends LayerBase {
  type: 'solid25d';
  solid: ConvexSolidKind;
  size: AnimatableNumber;
  heightRatio?: number;
  rotX: AnimatableNumber;
  rotY: AnimatableNumber;
  rotZ?: AnimatableNumber;
  focalLength?: number;
  baseColor: string;
  edgeColor?: string;
  lightDir?: [number, number, number];
}

export interface RigPoseSpec {
  torsoLean: AnimatableNumber; // radians
  headTilt: AnimatableNumber;
  shoulderL: AnimatableNumber;
  elbowL: AnimatableNumber;
  shoulderR: AnimatableNumber;
  elbowR: AnimatableNumber;
  hipL: AnimatableNumber;
  kneeL: AnimatableNumber;
  hipR: AnimatableNumber;
  kneeR: AnimatableNumber;
  squashY?: AnimatableNumber;
}

export type RigAnchorName = 'handL' | 'handR' | 'headTop' | 'chest' | 'footL' | 'footR';

export interface RigPropSpec {
  anchor: RigAnchorName;
  kind: 'pointer' | 'card' | 'orb' | 'spark';
  color: string;
  label?: string;
  scale?: number;
}

export interface RigLayerSpec extends LayerBase {
  type: 'rig';
  scale: AnimatableNumber;
  strokeColor: string;
  accentColor: string;
  lineWidth?: number;
  pose: RigPoseSpec;
  props?: RigPropSpec[];
}

export interface SplitCompareBarSpec {
  label: string;
  leftValue: number;
  rightValue: number;
  maxValue: number;
  unit: string;
}

export interface SplitCompareLayerSpec extends LayerBase {
  type: 'splitCompare';
  width: number;
  height: number;
  splitRatio: AnimatableNumber; // 0..1 divider x ratio
  leftTitle: string;
  leftBadge: string;
  leftColor: string;
  leftBg: string;
  rightTitle: string;
  rightBadge: string;
  rightColor: string;
  rightBg: string;
  revealProgress: AnimatableNumber;
  bars: SplitCompareBarSpec[];
}

export type LayerSpec =
  | BackgroundLayerSpec
  | ShapeLayerSpec
  | TextLayerSpec
  | Plane25DLayerSpec
  | Solid25DLayerSpec
  | RigLayerSpec
  | SplitCompareLayerSpec;

export interface CameraSpec {
  x?: AnimatableNumber;
  y?: AnimatableNumber;
  zoom?: AnimatableNumber;
  rotation?: AnimatableNumber;
}

export interface AudioCueSpec {
  t: number;
  kind: 'kick' | 'pulse' | 'chime' | 'whoosh' | 'accent';
  pitchHz?: number;
  gain?: number;
}

export interface SceneDocument {
  schemaVersion: typeof SCENE_SCHEMA_VERSION;
  id: string;
  title: string;
  description?: string;
  width: number;
  height: number;
  fps: number;
  duration: number;
  seed: number;
  camera?: CameraSpec;
  audioCues: AudioCueSpec[];
  layers: LayerSpec[];
}

export interface ValidationError {
  path: string;
  message: string;
}

export type ValidationResult =
  | { ok: true; value: SceneDocument }
  | { ok: false; errors: ValidationError[] };

const VALID_EASINGS = new Set<string>([
  'linear',
  'easeInQuad',
  'easeOutQuad',
  'easeInOutCubic',
  'easeOutQuart',
  'easeOutExpo',
  'easeInOutQuint',
  'easeOutBack',
]);

const VALID_FONTS = new Set<string>([
  'Space Grotesk',
  'Inter',
  'Noto Sans Bengali',
]);

const VALID_SOLIDS = new Set<string>(['box', 'prism', 'octahedron', 'frustum']);
const VALID_SHAPES = new Set<string>([
  'rect',
  'circle',
  'ring',
  'line',
  'wave',
  'polygon',
  'orbit',
]);
const VALID_CUES = new Set<string>(['kick', 'pulse', 'chime', 'whoosh', 'accent']);
const VALID_ANCHORS = new Set<string>([
  'handL',
  'handR',
  'headTop',
  'chest',
  'footL',
  'footR',
]);

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

function isFiniteNumber(v: unknown): v is number {
  return typeof v === 'number' && Number.isFinite(v);
}

function validateSpringConfig(
  v: unknown,
  path: string,
  errors: ValidationError[],
): void {
  if (!isRecord(v)) {
    errors.push({ path, message: 'Spring config must be an object' });
    return;
  }
  if (!isFiniteNumber(v.stiffness) || v.stiffness <= 0) {
    errors.push({ path: `${path}.stiffness`, message: 'Stiffness must be > 0' });
  }
  if (!isFiniteNumber(v.damping) || v.damping <= 0) {
    errors.push({ path: `${path}.damping`, message: 'Damping must be > 0' });
  }
  if (v.mass !== undefined && (!isFiniteNumber(v.mass) || v.mass <= 0)) {
    errors.push({ path: `${path}.mass`, message: 'Mass must be > 0' });
  }
  if (v.initialVelocity !== undefined && !isFiniteNumber(v.initialVelocity)) {
    errors.push({
      path: `${path}.initialVelocity`,
      message: 'initialVelocity must be finite',
    });
  }
}

function validateAnimatableNumber(
  v: unknown,
  path: string,
  errors: ValidationError[],
): void {
  if (isFiniteNumber(v)) return;
  if (Array.isArray(v)) {
    if (v.length === 0) {
      errors.push({ path, message: 'Keyframe track cannot be empty' });
      return;
    }
    let prevT = -Infinity;
    for (let i = 0; i < v.length; i++) {
      const kf = v[i];
      const kfPath = `${path}[${i}]`;
      if (!isRecord(kf)) {
        errors.push({ path: kfPath, message: 'Keyframe must be an object' });
        continue;
      }
      if (!isFiniteNumber(kf.t)) {
        errors.push({ path: `${kfPath}.t`, message: 'Keyframe t must be a finite number' });
      } else if (kf.t < prevT) {
        errors.push({ path: `${kfPath}.t`, message: 'Keyframe timestamps must be non-decreasing' });
      } else {
        prevT = kf.t;
      }
      if (!isFiniteNumber(kf.value)) {
        errors.push({ path: `${kfPath}.value`, message: 'Keyframe value must be a finite number' });
      }
      if (kf.easing !== undefined && (typeof kf.easing !== 'string' || !VALID_EASINGS.has(kf.easing))) {
        errors.push({ path: `${kfPath}.easing`, message: `Unknown easing: ${String(kf.easing)}` });
      }
      if (kf.spring !== undefined) {
        validateSpringConfig(kf.spring, `${kfPath}.spring`, errors);
      }
    }
    return;
  }
  if (isRecord(v) && v.kind === 'wave') {
    if (!isFiniteNumber(v.base)) errors.push({ path: `${path}.base`, message: 'wave.base must be finite' });
    if (!isFiniteNumber(v.amplitude)) errors.push({ path: `${path}.amplitude`, message: 'wave.amplitude must be finite' });
    if (!isFiniteNumber(v.frequency)) errors.push({ path: `${path}.frequency`, message: 'wave.frequency must be finite' });
    if (v.phase !== undefined && !isFiniteNumber(v.phase)) {
      errors.push({ path: `${path}.phase`, message: 'wave.phase must be finite' });
    }
    return;
  }
  if (isRecord(v) && v.kind === 'spring') {
    if (!isFiniteNumber(v.from)) errors.push({ path: `${path}.from`, message: 'spring.from must be finite' });
    if (!isFiniteNumber(v.to)) errors.push({ path: `${path}.to`, message: 'spring.to must be finite' });
    if (!isFiniteNumber(v.startTime)) errors.push({ path: `${path}.startTime`, message: 'spring.startTime must be finite' });
    validateSpringConfig(v.spring, `${path}.spring`, errors);
    return;
  }
  errors.push({ path, message: 'Must be a finite number, keyframe track, wave, or spring trigger' });
}

function validateTransform(
  v: unknown,
  path: string,
  errors: ValidationError[],
): void {
  if (v === undefined) return;
  if (!isRecord(v)) {
    errors.push({ path, message: 'Transform must be an object' });
    return;
  }
  const fields = ['x', 'y', 'scaleX', 'scaleY', 'rotation', 'opacity'] as const;
  for (const key of fields) {
    if (v[key] !== undefined) {
      validateAnimatableNumber(v[key], `${path}.${key}`, errors);
    }
  }
}

function validateLayer(
  raw: unknown,
  index: number,
  errors: ValidationError[],
): void {
  const path = `layers[${index}]`;
  if (!isRecord(raw)) {
    errors.push({ path, message: 'Layer must be an object' });
    return;
  }
  if (typeof raw.id !== 'string' || raw.id.trim().length === 0) {
    errors.push({ path: `${path}.id`, message: 'Layer id must be a non-empty string' });
  }
  if (!isFiniteNumber(raw.startTime) || raw.startTime < 0) {
    errors.push({ path: `${path}.startTime`, message: 'startTime must be >= 0' });
  }
  if (!isFiniteNumber(raw.endTime) || (isFiniteNumber(raw.startTime) && raw.endTime <= raw.startTime)) {
    errors.push({ path: `${path}.endTime`, message: 'endTime must be > startTime' });
  }
  validateTransform(raw.transform, `${path}.transform`, errors);

  switch (raw.type) {
    case 'background': {
      if (raw.style !== 'solid' && raw.style !== 'linearGradient' && raw.style !== 'radialGradient') {
        errors.push({ path: `${path}.style`, message: 'Invalid background style' });
      }
      if (!Array.isArray(raw.colors) || raw.colors.length === 0 || !raw.colors.every((c) => typeof c === 'string')) {
        errors.push({ path: `${path}.colors`, message: 'Background colors must be a non-empty string array' });
      }
      break;
    }
    case 'shape': {
      if (typeof raw.shape !== 'string' || !VALID_SHAPES.has(raw.shape)) {
        errors.push({ path: `${path}.shape`, message: `Invalid shape kind: ${String(raw.shape)}` });
      }
      if (raw.width !== undefined) validateAnimatableNumber(raw.width, `${path}.width`, errors);
      if (raw.height !== undefined) validateAnimatableNumber(raw.height, `${path}.height`, errors);
      if (raw.radius !== undefined) validateAnimatableNumber(raw.radius, `${path}.radius`, errors);
      break;
    }
    case 'text': {
      if (typeof raw.text !== 'string') {
        errors.push({ path: `${path}.text`, message: 'Text layer requires a string text field' });
      }
      if (typeof raw.fontFamily !== 'string' || !VALID_FONTS.has(raw.fontFamily)) {
        errors.push({ path: `${path}.fontFamily`, message: `Unsupported bundled fontFamily: ${String(raw.fontFamily)}` });
      }
      if (!isFiniteNumber(raw.fontSize) || raw.fontSize <= 0) {
        errors.push({ path: `${path}.fontSize`, message: 'fontSize must be > 0' });
      }
      if (!isFiniteNumber(raw.maxWidth) || raw.maxWidth <= 0) {
        errors.push({ path: `${path}.maxWidth`, message: 'maxWidth must be > 0' });
      }
      if (typeof raw.color !== 'string') {
        errors.push({ path: `${path}.color`, message: 'color must be a string' });
      }
      break;
    }
    case 'plane25d': {
      if (!isFiniteNumber(raw.width) || raw.width <= 0) {
        errors.push({ path: `${path}.width`, message: 'width must be > 0' });
      }
      if (!isFiniteNumber(raw.height) || raw.height <= 0) {
        errors.push({ path: `${path}.height`, message: 'height must be > 0' });
      }
      validateAnimatableNumber(raw.tiltX, `${path}.tiltX`, errors);
      validateAnimatableNumber(raw.tiltY, `${path}.tiltY`, errors);
      if (raw.yawZ !== undefined) validateAnimatableNumber(raw.yawZ, `${path}.yawZ`, errors);
      break;
    }
    case 'solid25d': {
      if (typeof raw.solid !== 'string' || !VALID_SOLIDS.has(raw.solid)) {
        errors.push({ path: `${path}.solid`, message: `Invalid convex solid kind: ${String(raw.solid)}` });
      }
      validateAnimatableNumber(raw.size, `${path}.size`, errors);
      validateAnimatableNumber(raw.rotX, `${path}.rotX`, errors);
      validateAnimatableNumber(raw.rotY, `${path}.rotY`, errors);
      if (raw.rotZ !== undefined) validateAnimatableNumber(raw.rotZ, `${path}.rotZ`, errors);
      if (typeof raw.baseColor !== 'string') {
        errors.push({ path: `${path}.baseColor`, message: 'baseColor must be a string' });
      }
      break;
    }
    case 'rig': {
      validateAnimatableNumber(raw.scale, `${path}.scale`, errors);
      if (!isRecord(raw.pose)) {
        errors.push({ path: `${path}.pose`, message: 'Rig pose must be an object' });
      } else {
        const joints = [
          'torsoLean',
          'headTilt',
          'shoulderL',
          'elbowL',
          'shoulderR',
          'elbowR',
          'hipL',
          'kneeL',
          'hipR',
          'kneeR',
        ] as const;
        for (const j of joints) {
          validateAnimatableNumber(raw.pose[j], `${path}.pose.${j}`, errors);
        }
        if (raw.pose.squashY !== undefined) {
          validateAnimatableNumber(raw.pose.squashY, `${path}.pose.squashY`, errors);
        }
      }
      if (raw.props !== undefined) {
        if (!Array.isArray(raw.props)) {
          errors.push({ path: `${path}.props`, message: 'props must be an array' });
        } else {
          raw.props.forEach((p, pi) => {
            if (!isRecord(p) || typeof p.anchor !== 'string' || !VALID_ANCHORS.has(p.anchor)) {
              errors.push({ path: `${path}.props[${pi}].anchor`, message: 'Invalid rig anchor name' });
            }
          });
        }
      }
      break;
    }
    case 'splitCompare': {
      if (!isFiniteNumber(raw.width) || raw.width <= 0) {
        errors.push({ path: `${path}.width`, message: 'width must be > 0' });
      }
      if (!isFiniteNumber(raw.height) || raw.height <= 0) {
        errors.push({ path: `${path}.height`, message: 'height must be > 0' });
      }
      validateAnimatableNumber(raw.splitRatio, `${path}.splitRatio`, errors);
      validateAnimatableNumber(raw.revealProgress, `${path}.revealProgress`, errors);
      if (!Array.isArray(raw.bars)) {
        errors.push({ path: `${path}.bars`, message: 'bars must be an array' });
      }
      break;
    }
    default:
      errors.push({ path: `${path}.type`, message: `Unknown layer type: ${String(raw.type)}` });
  }
}

export function validateSceneDocument(input: unknown): ValidationResult {
  const errors: ValidationError[] = [];
  if (!isRecord(input)) {
    return { ok: false, errors: [{ path: '$', message: 'SceneDocument must be a JSON object' }] };
  }

  if (input.schemaVersion !== SCENE_SCHEMA_VERSION) {
    errors.push({
      path: 'schemaVersion',
      message: `Expected schemaVersion ${SCENE_SCHEMA_VERSION}, got ${String(input.schemaVersion)}`,
    });
  }
  if (typeof input.id !== 'string' || input.id.trim().length === 0) {
    errors.push({ path: 'id', message: 'id must be a non-empty string' });
  }
  if (typeof input.title !== 'string' || input.title.trim().length === 0) {
    errors.push({ path: 'title', message: 'title must be a non-empty string' });
  }
  if (!isFiniteNumber(input.width) || input.width < 128 || input.width > 4096) {
    errors.push({ path: 'width', message: 'width must be between 128 and 4096' });
  }
  if (!isFiniteNumber(input.height) || input.height < 128 || input.height > 4096) {
    errors.push({ path: 'height', message: 'height must be between 128 and 4096' });
  }
  if (!isFiniteNumber(input.fps) || input.fps < 1 || input.fps > 120) {
    errors.push({ path: 'fps', message: 'fps must be between 1 and 120' });
  }
  if (!isFiniteNumber(input.duration) || input.duration <= 0 || input.duration > 300) {
    errors.push({ path: 'duration', message: 'duration must be between 0 and 300 seconds' });
  }
  if (!isFiniteNumber(input.seed)) {
    errors.push({ path: 'seed', message: 'seed must be a finite number' });
  }

  if (input.camera !== undefined) {
    if (!isRecord(input.camera)) {
      errors.push({ path: 'camera', message: 'camera must be an object' });
    } else {
      for (const k of ['x', 'y', 'zoom', 'rotation'] as const) {
        if (input.camera[k] !== undefined) {
          validateAnimatableNumber(input.camera[k], `camera.${k}`, errors);
        }
      }
    }
  }

  if (!Array.isArray(input.audioCues)) {
    errors.push({ path: 'audioCues', message: 'audioCues must be an array' });
  } else {
    input.audioCues.forEach((cue, i) => {
      if (!isRecord(cue)) {
        errors.push({ path: `audioCues[${i}]`, message: 'Audio cue must be an object' });
        return;
      }
      if (!isFiniteNumber(cue.t) || cue.t < 0) {
        errors.push({ path: `audioCues[${i}].t`, message: 'Cue t must be >= 0' });
      }
      if (typeof cue.kind !== 'string' || !VALID_CUES.has(cue.kind)) {
        errors.push({ path: `audioCues[${i}].kind`, message: `Invalid cue kind: ${String(cue.kind)}` });
      }
    });
  }

  if (!Array.isArray(input.layers) || input.layers.length === 0) {
    errors.push({ path: 'layers', message: 'layers must be a non-empty array' });
  } else {
    const seenIds = new Set<string>();
    input.layers.forEach((layer, i) => {
      validateLayer(layer, i, errors);
      if (isRecord(layer) && typeof layer.id === 'string') {
        if (seenIds.has(layer.id)) {
          errors.push({ path: `layers[${i}].id`, message: `Duplicate layer id "${layer.id}"` });
        }
        seenIds.add(layer.id);
      }
    });
  }

  if (errors.length > 0) {
    return { ok: false, errors };
  }

  return { ok: true, value: input as unknown as SceneDocument };
}

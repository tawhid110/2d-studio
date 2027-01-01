/**
 * Versioned SceneDocument Intermediate Representation (IR) and runtime validator.
 * Zero React or DOM-only dependencies.
 */

import { evalAnimatable } from './math';
import { projectConvexSolid } from './projector25d';

export const SCENE_SCHEMA_VERSION = 2 as const;
export type SupportedSchemaVersion = 1 | typeof SCENE_SCHEMA_VERSION;

export type SpatialUnit =
  | 'px'
  | '0..1'
  | 'px (top-level) | 0..1 (in group/stack)'
  | 'rad'
  | 'deg'
  | 'sec'
  | 'multiplier'
  | 'viewBox';

export interface LayerUnitSpec {
  positionUnit: SpatialUnit;
  sizeUnit: SpatialUnit;
  fields: Readonly<Record<string, SpatialUnit>>;
  notes?: string;
}

/**
 * Single source of truth for spatial units in SceneDocument IR v1 (`evaluate.ts` ground truth).
 *
 * KEY RULE:
 * - Top-level `LayerBase.transform.x/y` are evaluated in RAW PIXELS (`0..width`, `0..height`).
 * - Inside `group` / `stack` containers, `normalizeGroupedChild()` multiplies child spatial
 *   fields (`transform.x/y`, legacy `width`/`height`/`radius`/`x2`/`y2`/`maxWidth`/`size`,
 *   `callout` coords, `fx` coords/radius) by stage dimensions, so children inside containers
 *   use NORMALIZED `0..1` fractions relative to the container/slot.
 * - Newer primitives (`mockup`, `code_block`, `speech_bubble`, `gauge`) ALWAYS use NORMALIZED
 *   `0..1` `width`/`height` (scaled inside `evaluateLayerInternal`), while their top-level
 *   `transform.x/y` are RAW PIXELS (`px`).
 * - `group` and `stack` own `x`/`y`/`width`/`height`/`gap`/`padding` are ALWAYS NORMALIZED `0..1`.
 * - `transform.rotation` is in RADIANS (`rad`), whereas `group.rotation` and `camera.tiltDeg`
 *   are in DEGREES (`deg`).
 * - `LayerStyleProps` (`shadow.blur/offsetX/offsetY`, `strokeDash`) are ALWAYS NORMALIZED `0..1`
 *   (scaled by `min(width, height)`).
 */
export const UNIT_CONTRACT = {
  schemaVersion: SCENE_SCHEMA_VERSION,
  document: {
    width: 'px',
    height: 'px',
    duration: 'sec',
    'camera.x': 'px',
    'camera.y': 'px',
    'camera.zoom': 'multiplier',
    'camera.rotation': 'rad',
    'camera.tiltDeg': 'deg',
    'camera.shake.amp': 'px',
  },
  layerBase: {
    startTime: 'sec',
    endTime: 'sec',
    'transform.x': 'px (top-level) | 0..1 (in group/stack)',
    'transform.y': 'px (top-level) | 0..1 (in group/stack)',
    'transform.scaleX': 'multiplier',
    'transform.scaleY': 'multiplier',
    'transform.rotation': 'rad',
    'transform.opacity': '0..1',
    'shadow.blur': '0..1',
    'shadow.offsetX': '0..1',
    'shadow.offsetY': '0..1',
    strokeDash: '0..1',
    'layout.grow': 'multiplier',
    'layout.basis': '0..1',
    'layout.minWidth': 'px (main-axis) | 0..1 (cross-axis)',
    'layout.minHeight': 'px (main-axis) | 0..1 (cross-axis)',
  },
  layers: {
    group: {
      positionUnit: '0..1',
      sizeUnit: '0..1',
      fields: { x: '0..1', y: '0..1', width: '0..1', height: '0..1', scale: 'multiplier', rotation: 'deg', timeOffset: 'sec', 'clip.radius': 'px' },
      notes: 'Children are normalized by normalizeGroupedChild (child spatial coords become 0..1).',
    },
    stack: {
      positionUnit: '0..1',
      sizeUnit: '0..1',
      fields: { x: '0..1', y: '0..1', width: '0..1', height: '0..1', gap: '0..1', padding: '0..1', 'clip.radius': 'px' },
      notes: 'Children are positioned into computed slots; child transform.x/y act as 0..1 slot offsets.',
    },
    background: {
      positionUnit: 'px',
      sizeUnit: 'px',
      fields: { angleDeg: 'deg', parallax: '0..1', 'grid.spacing': 'px', 'grid.lineWidth': 'px', 'grid.dotRadius': 'px', 'grid.scrollSpeedY': 'px' },
      notes: 'Always covers full stage; unsupported inside group/stack.',
    },
    shape: {
      positionUnit: 'px (top-level) | 0..1 (in group/stack)',
      sizeUnit: 'px (top-level) | 0..1 (in group/stack)',
      fields: {
        'transform.x': 'px (top-level) | 0..1 (in group/stack)',
        'transform.y': 'px (top-level) | 0..1 (in group/stack)',
        width: 'px (top-level) | 0..1 (in group/stack)',
        height: 'px (top-level) | 0..1 (in group/stack)',
        radius: 'px (top-level) | 0..1 (in group/stack)',
        x2: 'px (top-level) | 0..1 (in group/stack)',
        y2: 'px (top-level) | 0..1 (in group/stack)',
        cornerRadius: 'px',
        lineWidth: 'px',
        dash: 'px',
        dashSpeed: 'px',
        startAngle: 'rad',
        endAngle: 'rad',
        drawProgress: '0..1',
        'wave.length': 'px (top-level) | 0..1 (in group/stack)',
        'wave.amplitude': 'px (top-level) | 0..1 (in group/stack)',
        'orbit.rx': 'px (top-level) | 0..1 (in group/stack)',
        'orbit.ry': 'px (top-level) | 0..1 (in group/stack)',
        'orbit.dotRadius': 'px (top-level) | 0..1 (in group/stack)',
        'signalPulses.radius': 'px',
        'path.viewBox': 'viewBox',
      },
    },
    text: {
      positionUnit: 'px (top-level) | 0..1 (in group/stack)',
      sizeUnit: 'px (top-level) | 0..1 (in group/stack)',
      fields: {
        'transform.x': 'px (top-level) | 0..1 (in group/stack)',
        'transform.y': 'px (top-level) | 0..1 (in group/stack)',
        fontSize: 'px',
        maxWidth: 'px (top-level) | 0..1 (in group/stack)',
        lineHeight: 'multiplier',
        backdropPadding: 'px',
        backdropRadius: 'px',
      },
    },
    plane25d: {
      positionUnit: 'px (top-level) | 0..1 (in group/stack)',
      sizeUnit: 'px (top-level) | 0..1 (in group/stack)',
      fields: {
        'transform.x': 'px (top-level) | 0..1 (in group/stack)',
        'transform.y': 'px (top-level) | 0..1 (in group/stack)',
        width: 'px (top-level) | 0..1 (in group/stack)',
        height: 'px (top-level) | 0..1 (in group/stack)',
        tiltX: 'rad',
        tiltY: 'rad',
        yawZ: 'rad',
        focalLength: 'px',
      },
    },
    solid25d: {
      positionUnit: 'px (top-level) | 0..1 (in group/stack)',
      sizeUnit: 'px (top-level) | 0..1 (in group/stack)',
      fields: {
        'transform.x': 'px (top-level) | 0..1 (in group/stack)',
        'transform.y': 'px (top-level) | 0..1 (in group/stack)',
        size: 'px (top-level) | 0..1 (in group/stack)',
        heightRatio: 'multiplier',
        rotX: 'rad',
        rotY: 'rad',
        rotZ: 'rad',
        focalLength: 'px',
      },
    },
    rig: {
      positionUnit: 'px (top-level) | 0..1 (in group/stack)',
      sizeUnit: 'multiplier',
      fields: {
        'transform.x': 'px (top-level) | 0..1 (in group/stack)',
        'transform.y': 'px (top-level) | 0..1 (in group/stack)',
        scale: 'multiplier',
        lineWidth: 'px',
        'pose.*': 'rad',
        'pose.squashY': 'multiplier',
      },
    },
    splitCompare: {
      positionUnit: 'px (top-level) | 0..1 (in group/stack)',
      sizeUnit: 'px (top-level) | 0..1 (in group/stack)',
      fields: {
        'transform.x': 'px (top-level) | 0..1 (in group/stack)',
        'transform.y': 'px (top-level) | 0..1 (in group/stack)',
        width: 'px (top-level) | 0..1 (in group/stack)',
        height: 'px (top-level) | 0..1 (in group/stack)',
        splitRatio: '0..1',
        revealProgress: '0..1',
      },
    },
    counter: {
      positionUnit: 'px (top-level) | 0..1 (in group/stack)',
      sizeUnit: 'px',
      fields: {
        'transform.x': 'px (top-level) | 0..1 (in group/stack)',
        'transform.y': 'px (top-level) | 0..1 (in group/stack)',
        fontSize: 'px',
        startSec: 'sec',
        durationSec: 'sec',
      },
    },
    callout: {
      positionUnit: 'px (top-level) | 0..1 (in group/stack)',
      sizeUnit: 'px',
      fields: {
        targetX: 'px (top-level) | 0..1 (in group/stack)',
        targetY: 'px (top-level) | 0..1 (in group/stack)',
        labelX: 'px (top-level) | 0..1 (in group/stack)',
        labelY: 'px (top-level) | 0..1 (in group/stack)',
        drawProgress: '0..1',
      },
      notes: 'Renderer uses targetX/Y and labelX/Y directly and ignores transform.x/y.',
    },
    fx: {
      positionUnit: 'px (top-level) | 0..1 (in group/stack)',
      sizeUnit: 'px (top-level) | 0..1 (in group/stack)',
      fields: {
        x: 'px (top-level) | 0..1 (in group/stack)',
        y: 'px (top-level) | 0..1 (in group/stack)',
        radius: 'px (top-level) | 0..1 (in group/stack)',
        startSec: 'sec',
        durationSec: 'sec',
      },
      notes: 'Renderer translates by fx.x/fx.y directly and ignores transform.x/y.',
    },
    mockup: {
      positionUnit: 'px (top-level) | 0..1 (in group/stack)',
      sizeUnit: '0..1',
      fields: {
        'transform.x': 'px (top-level) | 0..1 (in group/stack)',
        'transform.y': 'px (top-level) | 0..1 (in group/stack)',
        width: '0..1',
        height: '0..1',
        cornerRadius: '0..1',
      },
      notes: 'MIXED UNITS at top level: transform.x/y are px, width/height/cornerRadius are 0..1.',
    },
    code_block: {
      positionUnit: 'px (top-level) | 0..1 (in group/stack)',
      sizeUnit: '0..1',
      fields: {
        'transform.x': 'px (top-level) | 0..1 (in group/stack)',
        'transform.y': 'px (top-level) | 0..1 (in group/stack)',
        width: '0..1',
        height: '0..1',
        revealProgress: '0..1',
      },
      notes: 'MIXED UNITS at top level: transform.x/y are px, width/height are 0..1.',
    },
    speech_bubble: {
      positionUnit: 'px (top-level) | 0..1 (in group/stack)',
      sizeUnit: '0..1',
      fields: {
        'transform.x': 'px (top-level) | 0..1 (in group/stack)',
        'transform.y': 'px (top-level) | 0..1 (in group/stack)',
        width: '0..1',
        height: '0..1',
        revealProgress: '0..1',
      },
      notes: 'MIXED UNITS at top level: transform.x/y are px, width/height are 0..1.',
    },
    gauge: {
      positionUnit: 'px (top-level) | 0..1 (in group/stack)',
      sizeUnit: '0..1',
      fields: {
        'transform.x': 'px (top-level) | 0..1 (in group/stack)',
        'transform.y': 'px (top-level) | 0..1 (in group/stack)',
        width: '0..1',
        height: '0..1',
      },
      notes: 'MIXED UNITS at top level: transform.x/y are px, width/height are 0..1.',
    },
    image: {
      positionUnit: 'px (top-level) | 0..1 (in group/stack)',
      sizeUnit: '0..1',
      fields: {
        'transform.x': 'px (top-level) | 0..1 (in group/stack)',
        'transform.y': 'px (top-level) | 0..1 (in group/stack)',
        width: '0..1',
        height: '0..1',
        cornerRadius: '0..1',
      },
      notes: 'MIXED UNITS at top level: transform.x/y are px, width/height/cornerRadius are 0..1.',
    },
  } satisfies Record<LayerSpec['type'], LayerUnitSpec>,
} as const;

export type AspectPreset = '9:16' | '16:9';
export type ThemeId =
  | 'dark_slate'
  | 'paper_editorial'
  | 'manga_ink'
  | 'terminal_dark'
  | 'warm_sunset';

export interface LayerStyleProps {
  shadow?: { color?: string; blur: number; offsetX?: number; offsetY?: number };
  strokeDash?: number[];
  fillGradient?: {
    type: 'linear' | 'radial';
    angle?: number;
    stops: Array<{ offset: number; color: string }>;
  };
}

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

export interface LayerBase extends LayerStyleProps {
  id: string;
  name?: string;
  visible?: boolean;
  startTime: number;
  endTime: number;
  zIndex?: number;
  transform?: TransformSpec;
  screenSpace?: boolean;
  allowOverlap?: boolean;
  role?: 'content' | 'decoration' | 'footer';
  attachTo?: string;
  layout?: {
    grow?: number;
    basis?: number;
    minWidth?: number;
    minHeight?: number;
  };
}

export interface GroupLayerSpec extends Omit<LayerBase, 'transform' | 'startTime' | 'endTime'> {
  type: 'group';
  startTime?: number;
  endTime?: number;
  x: AnimatableNumber;
  y: AnimatableNumber;
  width?: number;
  height?: number;
  scale?: AnimatableNumber;
  rotation?: AnimatableNumber; // degrees
  opacity?: AnimatableNumber;
  timeOffset?: number;
  clip?: boolean | { radius?: number };
  children: LayerSpec[];
}

export interface StackLayerSpec extends Omit<LayerBase, 'transform' | 'startTime' | 'endTime'> {
  type: 'stack';
  startTime?: number;
  endTime?: number;
  x: number;
  y: number;
  width: number;
  height: number;
  direction: 'row' | 'column';
  gap?: number;
  padding?: number | [number, number];
  align?: 'start' | 'center' | 'end' | 'stretch';
  justify?: 'start' | 'center' | 'end' | 'space-between';
  wrap?: boolean;
  clip?: boolean | { radius?: number };
  opacity?: AnimatableNumber;
  children: LayerSpec[];
}

export interface BackgroundLayerSpec extends LayerBase {
  type: 'background';
  style:
    | 'solid'
    | 'linearGradient'
    | 'radialGradient'
    | 'paper_grid'
    | 'dot_matrix'
    | 'speed_lines'
    | 'gradient_mesh';
  colors: string[];
  angleDeg?: number;
  parallax?: number;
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
  | 'orbit'
  | 'arrow'
  | 'arc'
  | 'path';

export interface VectorPathSpec {
  viewBox: { x: number; y: number; width: number; height: number };
  points: Array<{ x: number; y: number }>;
}

export interface SignalPulsesSpec {
  count: number;
  speed: number;
  color: string;
  radius?: number;
}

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
    mode?: 'sine' | 'bars' | 'pulse' | 'area';
    barCount?: number;
    fillOpacity?: number;
    mirror?: boolean;
  };
  /** Used for shape === 'line' */
  x2?: AnimatableNumber;
  y2?: AnimatableNumber;
  startAngle?: number;
  endAngle?: number;
  drawProgress?: AnimatableNumber;
  signalPulses?: SignalPulsesSpec;
  path?: VectorPathSpec;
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

export interface CounterLayerSpec extends LayerBase {
  type: 'counter';
  from: number;
  to: number;
  startSec: number;
  durationSec: number;
  decimals: number;
  prefix?: string;
  suffix?: string;
  ease?: EasingName;
  color: string;
  fontSize: number;
  label?: string;
  fontFamily?: StudioFontFamily;
  fontWeight?: 400 | 600 | 700;
}

export interface CalloutLayerSpec extends LayerBase {
  type: 'callout';
  targetX: number;
  targetY: number;
  labelX: number;
  labelY: number;
  text: string;
  color: string;
  elbowStyle?: 'angled' | 'straight';
  drawProgress?: AnimatableNumber;
}

export type FxVariant = 'pulse_rings' | 'starburst' | 'sparks' | 'scan_beam';

export interface FxLayerSpec extends LayerBase {
  type: 'fx';
  variant: FxVariant;
  x: number;
  y: number;
  radius: number;
  color: string;
  startSec: number;
  durationSec: number;
  seedOffset?: number;
  count?: number;
}

export interface MockupLayerSpec extends LayerBase {
  type: 'mockup';
  width: number;
  height: number;
  device?: 'phone' | 'browser' | 'terminal_window' | 'card';
  title?: string;
  url?: string;
  chromeColor?: string;
  screenColor?: string;
  borderColor?: string;
  cornerRadius?: number;
}

export type CodeLanguage = 'ts' | 'js' | 'python' | 'json' | 'bash' | 'plain';

export interface CodeBlockLayerSpec extends LayerBase {
  type: 'code_block';
  width: number;
  height: number;
  code: string;
  language?: CodeLanguage;
  highlightLines?: number[];
  lineNumbers?: boolean;
  revealProgress?: AnimatableNumber;
}

export interface SpeechBubbleLayerSpec extends LayerBase {
  type: 'speech_bubble';
  width: number;
  height: number;
  text: string;
  style?: 'round' | 'manga' | 'thought' | 'shout';
  tailDirection?: 'bottom-left' | 'bottom-right' | 'top-left' | 'top-right' | 'left' | 'right' | 'none';
  fill?: string;
  stroke?: string;
  textColor?: string;
  revealProgress?: AnimatableNumber;
}

export interface GaugeThreshold {
  at: number;
  color: string;
}

export interface GaugeLayerSpec extends LayerBase {
  type: 'gauge';
  width: number;
  height: number;
  variant?: 'arc' | 'ring' | 'bar';
  value: AnimatableNumber;
  min?: number;
  max?: number;
  label?: string;
  unit?: string;
  trackColor?: string;
  fillColor?: string;
  thresholds?: GaugeThreshold[];
}

export type ImageFitMode = 'contain' | 'cover' | 'fill';

export interface ImageLayerSpec extends LayerBase {
  type: 'image';
  assetId: string;
  width: number;
  height: number;
  fit?: ImageFitMode;
  cornerRadius?: number;
}

export type LayerSpec =
  | GroupLayerSpec
  | StackLayerSpec
  | BackgroundLayerSpec
  | ShapeLayerSpec
  | TextLayerSpec
  | Plane25DLayerSpec
  | Solid25DLayerSpec
  | RigLayerSpec
  | SplitCompareLayerSpec
  | CounterLayerSpec
  | CalloutLayerSpec
  | FxLayerSpec
  | MockupLayerSpec
  | CodeBlockLayerSpec
  | SpeechBubbleLayerSpec
  | GaugeLayerSpec
  | ImageLayerSpec;

export interface CameraSpec {
  x?: AnimatableNumber;
  y?: AnimatableNumber;
  zoom?: AnimatableNumber;
  rotation?: AnimatableNumber;
  tiltDeg?: AnimatableNumber;
  shake?: {
    startSec: number;
    durationSec: number;
    amp: number;
    freq?: number;
  };
}

export type TransitionType = 'cut' | 'fade' | 'wipe_left' | 'wipe_up' | 'zoom_punch';

export interface TransitionInSpec {
  type: TransitionType;
  durationSec: number;
}

export interface AudioCueSpec {
  t: number;
  kind:
    | 'kick'
    | 'pulse'
    | 'chime'
    | 'whoosh'
    | 'accent'
    | 'impact'
    | 'pop'
    | 'tick'
    | 'riser'
    | 'bass_drop'
    | 'glitch'
    | 'ding';
  pitchHz?: number;
  gain?: number;
}

export interface AudioTrackSpec {
  id: string;
  assetId: string;
  startSec?: number;
  offsetSec?: number;
  durationSec?: number;
  volume?: number;
  fadeInSec?: number;
  fadeOutSec?: number;
  loop?: boolean;
}

export interface SceneDocument {
  schemaVersion: SupportedSchemaVersion;
  id: string;
  title: string;
  description?: string;
  width: number;
  height: number;
  fps: number;
  duration?: number;
  seed: number;
  masterVolume?: number;
  camera?: CameraSpec;
  transitionIn?: TransitionInSpec;
  audioCues?: AudioCueSpec[];
  audioTracks?: AudioTrackSpec[];
  theme?: ThemeId;
  hideCaptionBar?: boolean;
  layers?: LayerSpec[];
  scenes?: SceneSegment[];
}

export type CompleteSceneDocument = SceneDocument & {
  duration: number;
  audioCues: AudioCueSpec[];
  layers: LayerSpec[];
};

export type Animatable = AnimatableNumber;
export type SceneNode = LayerSpec;
export interface SceneSegment {
  id: string;
  duration: number;
  background?: string | BackgroundLayerSpec;
  camera?: CameraSpec;
  transitionIn?: TransitionInSpec;
  header?: TextLayerSpec;
  caption?: TextLayerSpec;
  audioCues?: AudioCueSpec[];
  theme?: ThemeId;
  hideCaptionBar?: boolean;
  layers: LayerSpec[];
}
export type SceneDef = SceneSegment;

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
  'arrow',
  'arc',
  'path',
]);
const VALID_CUES = new Set<string>([
  'kick',
  'pulse',
  'chime',
  'whoosh',
  'accent',
  'impact',
  'pop',
  'tick',
  'riser',
  'bass_drop',
  'glitch',
  'ding',
]);
const VALID_THEMES = new Set<string>([
  'dark_slate',
  'paper_editorial',
  'manga_ink',
  'terminal_dark',
  'warm_sunset',
]);
const VALID_CODE_LANGUAGES = new Set<string>(['ts', 'js', 'python', 'json', 'bash', 'plain']);
const VALID_FX = new Set<string>(['pulse_rings', 'starburst', 'sparks', 'scan_beam']);
const VALID_TRANSITIONS = new Set<string>([
  'cut',
  'fade',
  'wipe_left',
  'wipe_up',
  'zoom_punch',
]);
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
  parentPath = 'layers',
  depth = 0,
): void {
  const path = `${parentPath}[${index}]`;
  if (!isRecord(raw)) {
    errors.push({ path, message: 'Layer must be an object' });
    return;
  }
  if (typeof raw.id !== 'string' || raw.id.trim().length === 0) {
    errors.push({ path: `${path}.id`, message: 'Layer id must be a non-empty string' });
  }
  const containers = raw.type === 'group' || raw.type === 'stack';
  if ((!containers || raw.startTime !== undefined) && (!isFiniteNumber(raw.startTime) || raw.startTime < 0)) {
    errors.push({ path: `${path}.startTime`, message: 'startTime must be >= 0' });
  }
  if ((!containers || raw.endTime !== undefined) && (!isFiniteNumber(raw.endTime) || (isFiniteNumber(raw.startTime) && raw.endTime <= raw.startTime))) {
    errors.push({ path: `${path}.endTime`, message: 'endTime must be > startTime' });
  }
  if (raw.allowOverlap !== undefined && typeof raw.allowOverlap !== 'boolean') {
    errors.push({ path: `${path}.allowOverlap`, message: 'allowOverlap must be a boolean' });
  }
  if (raw.role !== undefined && raw.role !== 'content' && raw.role !== 'decoration' && raw.role !== 'footer') {
    errors.push({ path: `${path}.role`, message: 'role must be content, decoration, or footer' });
  }
  if (raw.attachTo !== undefined && typeof raw.attachTo !== 'string') {
    errors.push({ path: `${path}.attachTo`, message: 'attachTo must be a layer id' });
  }
  if (raw.layout !== undefined) {
    if (!isRecord(raw.layout)) {
      errors.push({ path: `${path}.layout`, message: 'layout must be an object' });
    } else {
      for (const key of ['grow', 'basis', 'minWidth', 'minHeight'] as const) {
        if (raw.layout[key] !== undefined && (!isFiniteNumber(raw.layout[key]) || raw.layout[key] < 0)) {
          errors.push({ path: `${path}.layout.${key}`, message: `${key} must be a finite non-negative number` });
        }
      }
    }
  }
  if (raw.screenSpace !== undefined && typeof raw.screenSpace !== 'boolean') {
    errors.push({ path: `${path}.screenSpace`, message: 'screenSpace must be a boolean' });
  }
  if (raw.visible !== undefined && typeof raw.visible !== 'boolean') {
    errors.push({ path: `${path}.visible`, message: 'visible must be a boolean' });
  }
  validateTransform(raw.transform, `${path}.transform`, errors);
  if (raw.shadow !== undefined) {
    if (!isRecord(raw.shadow)) {
      errors.push({ path: `${path}.shadow`, message: 'shadow must be an object' });
    } else {
      if (!isFiniteNumber(raw.shadow.blur) || raw.shadow.blur < 0 || raw.shadow.blur > 1) {
        errors.push({ path: `${path}.shadow.blur`, message: 'shadow blur must be between 0 and 1' });
      }
      for (const key of ['offsetX', 'offsetY'] as const) {
        if (raw.shadow[key] !== undefined && (!isFiniteNumber(raw.shadow[key]) || raw.shadow[key] < 0 || raw.shadow[key] > 1)) {
          errors.push({ path: `${path}.shadow.${key}`, message: `${key} must be between 0 and 1` });
        }
      }
      if (raw.shadow.color !== undefined && typeof raw.shadow.color !== 'string') {
        errors.push({ path: `${path}.shadow.color`, message: 'shadow color must be a string' });
      }
    }
  }
  if (raw.strokeDash !== undefined && (!Array.isArray(raw.strokeDash) ||
      !raw.strokeDash.every((value) => isFiniteNumber(value) && value >= 0 && value <= 1))) {
    errors.push({ path: `${path}.strokeDash`, message: 'strokeDash values must be normalized fractions between 0 and 1' });
  }
  if (raw.fillGradient !== undefined) {
    if (!isRecord(raw.fillGradient) || !['linear', 'radial'].includes(String(raw.fillGradient.type)) ||
        !Array.isArray(raw.fillGradient.stops) || raw.fillGradient.stops.length < 2) {
      errors.push({ path: `${path}.fillGradient`, message: 'fillGradient requires a linear or radial type and at least two stops' });
    } else {
      raw.fillGradient.stops.forEach((stop, stopIndex) => {
        if (!isRecord(stop) || !isFiniteNumber(stop.offset) || stop.offset < 0 || stop.offset > 1 || typeof stop.color !== 'string') {
          errors.push({ path: `${path}.fillGradient.stops[${stopIndex}]`, message: 'Gradient stops require normalized offset and color' });
        }
      });
      if (raw.fillGradient.angle !== undefined && !isFiniteNumber(raw.fillGradient.angle)) {
        errors.push({ path: `${path}.fillGradient.angle`, message: 'gradient angle must be finite' });
      }
    }
  }

  switch (raw.type) {
    case 'group':
    case 'stack': {
      if (depth >= 4) {
        errors.push({ path, message: 'group/stack nesting depth must not exceed 4' });
      }
      if (!Array.isArray(raw.children)) {
        errors.push({ path: `${path}.children`, message: 'children must be an array' });
      } else {
        raw.children.forEach((child, childIndex) =>
          validateLayer(child, childIndex, errors, `${path}.children`, depth + 1),
        );
      }
      for (const key of raw.type === 'group' ? ['x', 'y'] : ['x', 'y', 'width', 'height']) {
        if (!isFiniteNumber(raw[key])) errors.push({ path: `${path}.${key}`, message: `${key} must be finite` });
      }
      if (raw.type === 'group') {
        validateAnimatableNumber(raw.x, `${path}.x`, errors);
        validateAnimatableNumber(raw.y, `${path}.y`, errors);
        for (const key of ['scale', 'rotation', 'opacity'] as const) {
          if (raw[key] !== undefined) validateAnimatableNumber(raw[key], `${path}.${key}`, errors);
        }
        for (const key of ['width', 'height'] as const) {
          if (raw[key] !== undefined && (!isFiniteNumber(raw[key]) || raw[key] <= 0)) {
            errors.push({ path: `${path}.${key}`, message: `${key} must be > 0` });
          }
        }
        if (raw.timeOffset !== undefined && (!isFiniteNumber(raw.timeOffset) || raw.timeOffset < 0)) {
          errors.push({ path: `${path}.timeOffset`, message: 'timeOffset must be >= 0' });
        }
        if (raw.clip !== undefined && typeof raw.clip !== 'boolean' && !isRecord(raw.clip)) {
          errors.push({ path: `${path}.clip`, message: 'clip must be a boolean or object' });
        }
        const clipEnabled = raw.clip === true || isRecord(raw.clip);
        if (clipEnabled && (!isFiniteNumber(raw.width) || raw.width <= 0 || !isFiniteNumber(raw.height) || raw.height <= 0)) {
          errors.push({ path: `${path}.clip`, message: 'Clipped group requires positive width and height' });
        }
      } else {
        if (!isFiniteNumber(raw.width) || raw.width <= 0) errors.push({ path: `${path}.width`, message: 'width must be > 0' });
        if (!isFiniteNumber(raw.height) || raw.height <= 0) errors.push({ path: `${path}.height`, message: 'height must be > 0' });
        if (raw.direction !== 'row' && raw.direction !== 'column') errors.push({ path: `${path}.direction`, message: 'direction must be row or column' });
        if (raw.gap !== undefined && (!isFiniteNumber(raw.gap) || raw.gap < 0)) errors.push({ path: `${path}.gap`, message: 'gap must be >= 0' });
        if (raw.padding !== undefined && !(isFiniteNumber(raw.padding) && raw.padding >= 0) && !(Array.isArray(raw.padding) && raw.padding.length === 2 && raw.padding.every((n) => isFiniteNumber(n) && n >= 0))) {
          errors.push({ path: `${path}.padding`, message: 'padding must be non-negative number or pair' });
        }
        if (raw.align !== undefined && !['start', 'center', 'end', 'stretch'].includes(String(raw.align))) errors.push({ path: `${path}.align`, message: 'Invalid stack align' });
        if (raw.justify !== undefined && !['start', 'center', 'end', 'space-between'].includes(String(raw.justify))) errors.push({ path: `${path}.justify`, message: 'Invalid stack justify' });
        if (raw.wrap !== undefined && typeof raw.wrap !== 'boolean') errors.push({ path: `${path}.wrap`, message: 'wrap must be a boolean' });
        if (raw.opacity !== undefined) validateAnimatableNumber(raw.opacity, `${path}.opacity`, errors);
      }
      break;
    }
    case 'mockup': {
      for (const key of ['width', 'height'] as const) {
        if (!isFiniteNumber(raw[key]) || raw[key] <= 0 || raw[key] > 1) {
          errors.push({ path: `${path}.${key}`, message: `${key} must be a normalized fraction in (0, 1]` });
        }
      }
      if (raw.device !== undefined && !['phone', 'browser', 'terminal_window', 'card'].includes(String(raw.device))) {
        errors.push({ path: `${path}.device`, message: 'Invalid mockup device' });
      }
      for (const key of ['title', 'url', 'chromeColor', 'screenColor', 'borderColor'] as const) {
        if (raw[key] !== undefined && typeof raw[key] !== 'string') errors.push({ path: `${path}.${key}`, message: `${key} must be a string` });
      }
      if (raw.cornerRadius !== undefined && (!isFiniteNumber(raw.cornerRadius) || raw.cornerRadius < 0 || raw.cornerRadius > 1)) {
        errors.push({ path: `${path}.cornerRadius`, message: 'cornerRadius must be between 0 and 1' });
      }
      break;
    }
    case 'code_block': {
      for (const key of ['width', 'height'] as const) {
        if (!isFiniteNumber(raw[key]) || raw[key] <= 0 || raw[key] > 1) {
          errors.push({ path: `${path}.${key}`, message: `${key} must be a normalized fraction in (0, 1]` });
        }
      }
      if (typeof raw.code !== 'string') errors.push({ path: `${path}.code`, message: 'code must be a string' });
      if (raw.language !== undefined && !VALID_CODE_LANGUAGES.has(String(raw.language))) errors.push({ path: `${path}.language`, message: 'Invalid code language' });
      if (raw.highlightLines !== undefined && (!Array.isArray(raw.highlightLines) || !raw.highlightLines.every((line) => Number.isInteger(line) && (line as number) > 0))) {
        errors.push({ path: `${path}.highlightLines`, message: 'highlightLines must contain positive line numbers' });
      }
      if (raw.lineNumbers !== undefined && typeof raw.lineNumbers !== 'boolean') errors.push({ path: `${path}.lineNumbers`, message: 'lineNumbers must be a boolean' });
      if (raw.revealProgress !== undefined) validateAnimatableNumber(raw.revealProgress, `${path}.revealProgress`, errors);
      break;
    }
    case 'speech_bubble': {
      for (const key of ['width', 'height'] as const) {
        if (!isFiniteNumber(raw[key]) || raw[key] <= 0 || raw[key] > 1) {
          errors.push({ path: `${path}.${key}`, message: `${key} must be a normalized fraction in (0, 1]` });
        }
      }
      if (typeof raw.text !== 'string') errors.push({ path: `${path}.text`, message: 'text must be a string' });
      if (raw.style !== undefined && !['round', 'manga', 'thought', 'shout'].includes(String(raw.style))) errors.push({ path: `${path}.style`, message: 'Invalid speech bubble style' });
      if (raw.tailDirection !== undefined && !['bottom-left', 'bottom-right', 'top-left', 'top-right', 'left', 'right', 'none'].includes(String(raw.tailDirection))) {
        errors.push({ path: `${path}.tailDirection`, message: 'Invalid tailDirection' });
      }
      for (const key of ['fill', 'stroke', 'textColor'] as const) {
        if (raw[key] !== undefined && typeof raw[key] !== 'string') errors.push({ path: `${path}.${key}`, message: `${key} must be a string` });
      }
      if (raw.revealProgress !== undefined) validateAnimatableNumber(raw.revealProgress, `${path}.revealProgress`, errors);
      break;
    }
    case 'gauge': {
      for (const key of ['width', 'height'] as const) {
        if (!isFiniteNumber(raw[key]) || raw[key] <= 0 || raw[key] > 1) {
          errors.push({ path: `${path}.${key}`, message: `${key} must be a normalized fraction in (0, 1]` });
        }
      }
      validateAnimatableNumber(raw.value, `${path}.value`, errors);
      for (const key of ['min', 'max'] as const) {
        if (raw[key] !== undefined && !isFiniteNumber(raw[key])) errors.push({ path: `${path}.${key}`, message: `${key} must be finite` });
      }
      if (isFiniteNumber(raw.min) && isFiniteNumber(raw.max) && raw.max <= raw.min) errors.push({ path: `${path}.max`, message: 'max must be greater than min' });
      if (raw.variant !== undefined && !['arc', 'ring', 'bar'].includes(String(raw.variant))) errors.push({ path: `${path}.variant`, message: 'Invalid gauge variant' });
      for (const key of ['label', 'unit', 'trackColor', 'fillColor'] as const) {
        if (raw[key] !== undefined && typeof raw[key] !== 'string') errors.push({ path: `${path}.${key}`, message: `${key} must be a string` });
      }
      if (raw.thresholds !== undefined && (!Array.isArray(raw.thresholds) || !raw.thresholds.every((threshold) => isRecord(threshold) && isFiniteNumber(threshold.at) && typeof threshold.color === 'string'))) {
        errors.push({ path: `${path}.thresholds`, message: 'thresholds require finite at values and colors' });
      }
      break;
    }
    case 'background': {
      if (!['solid', 'linearGradient', 'radialGradient', 'paper_grid', 'dot_matrix', 'speed_lines', 'gradient_mesh'].includes(String(raw.style))) {
        errors.push({ path: `${path}.style`, message: 'Invalid background style' });
      }
      if (!Array.isArray(raw.colors) || raw.colors.length === 0 || !raw.colors.every((c) => typeof c === 'string')) {
        errors.push({ path: `${path}.colors`, message: 'Background colors must be a non-empty string array' });
      }
      if (raw.parallax !== undefined && (!isFiniteNumber(raw.parallax) || raw.parallax < 0 || raw.parallax > 1)) {
        errors.push({ path: `${path}.parallax`, message: 'parallax must be between 0 and 1' });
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
      if (raw.x2 !== undefined) validateAnimatableNumber(raw.x2, `${path}.x2`, errors);
      if (raw.y2 !== undefined) validateAnimatableNumber(raw.y2, `${path}.y2`, errors);
      if (raw.drawProgress !== undefined) validateAnimatableNumber(raw.drawProgress, `${path}.drawProgress`, errors);
      if (raw.wave !== undefined) {
        if (!isRecord(raw.wave)) {
          errors.push({ path: `${path}.wave`, message: 'wave must be an object' });
        } else {
          for (const key of ['length', 'cycles', 'phaseSpeed'] as const) {
            if (!isFiniteNumber(raw.wave[key])) errors.push({ path: `${path}.wave.${key}`, message: `${key} must be finite` });
          }
          if (raw.wave.amplitude !== undefined) validateAnimatableNumber(raw.wave.amplitude, `${path}.wave.amplitude`, errors);
          if (raw.wave.samples !== undefined && (!isFiniteNumber(raw.wave.samples) || raw.wave.samples < 2)) {
            errors.push({ path: `${path}.wave.samples`, message: 'samples must be >= 2' });
          }
          if (raw.wave.harmonics !== undefined && (!isFiniteNumber(raw.wave.harmonics) || raw.wave.harmonics < 1)) {
            errors.push({ path: `${path}.wave.harmonics`, message: 'harmonics must be >= 1' });
          }
          if (raw.wave.mode !== undefined && !['sine', 'bars', 'pulse', 'area'].includes(String(raw.wave.mode))) {
            errors.push({ path: `${path}.wave.mode`, message: 'Invalid wave mode' });
          }
          if (raw.wave.barCount !== undefined && (!isFiniteNumber(raw.wave.barCount) || raw.wave.barCount < 1)) {
            errors.push({ path: `${path}.wave.barCount`, message: 'barCount must be >= 1' });
          }
          if (raw.wave.fillOpacity !== undefined && (!isFiniteNumber(raw.wave.fillOpacity) || raw.wave.fillOpacity < 0 || raw.wave.fillOpacity > 1)) {
            errors.push({ path: `${path}.wave.fillOpacity`, message: 'fillOpacity must be between 0 and 1' });
          }
          if (raw.wave.mirror !== undefined && typeof raw.wave.mirror !== 'boolean') {
            errors.push({ path: `${path}.wave.mirror`, message: 'mirror must be a boolean' });
          }
        }
      }
      if (raw.signalPulses !== undefined) {
        if (!isRecord(raw.signalPulses)) {
          errors.push({ path: `${path}.signalPulses`, message: 'signalPulses must be an object' });
        } else {
          if (!isFiniteNumber(raw.signalPulses.count) || raw.signalPulses.count < 0) {
            errors.push({ path: `${path}.signalPulses.count`, message: 'count must be >= 0' });
          }
          if (!isFiniteNumber(raw.signalPulses.speed)) {
            errors.push({ path: `${path}.signalPulses.speed`, message: 'speed must be finite' });
          }
          if (raw.signalPulses.radius !== undefined && (!isFiniteNumber(raw.signalPulses.radius) || raw.signalPulses.radius <= 0)) {
            errors.push({ path: `${path}.signalPulses.radius`, message: 'radius must be > 0' });
          }
          if (typeof raw.signalPulses.color !== 'string') {
            errors.push({ path: `${path}.signalPulses.color`, message: 'color must be a string' });
          }
        }
      }
      if (raw.shape === 'arc') {
        if (raw.startAngle !== undefined && !isFiniteNumber(raw.startAngle)) {
          errors.push({ path: `${path}.startAngle`, message: 'startAngle must be finite' });
        }
        if (raw.endAngle !== undefined && !isFiniteNumber(raw.endAngle)) {
          errors.push({ path: `${path}.endAngle`, message: 'endAngle must be finite' });
        }
      }
      if (raw.shape === 'path') {
        if (!isRecord(raw.path) || !isRecord(raw.path.viewBox) || !Array.isArray(raw.path.points)) {
          errors.push({ path: `${path}.path`, message: 'path requires a viewBox and points array' });
        } else {
          if (raw.path.points.length < 2) {
            errors.push({ path: `${path}.path.points`, message: 'Path requires at least two points' });
          }
          const vb = raw.path.viewBox;
          for (const key of ['x', 'y', 'width', 'height'] as const) {
            if (!isFiniteNumber(vb[key]) || (key === 'width' || key === 'height') && vb[key] <= 0) {
              errors.push({ path: `${path}.path.viewBox.${key}`, message: 'viewBox values must be finite and dimensions positive' });
            }
          }
          raw.path.points.forEach((point, pointIndex) => {
            if (!isRecord(point) || !isFiniteNumber(point.x) || !isFiniteNumber(point.y)) {
              errors.push({ path: `${path}.path.points[${pointIndex}]`, message: 'Path points require finite x and y values' });
            }
          });
        }
      }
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
    case 'counter': {
      for (const key of ['from', 'to', 'startSec', 'durationSec', 'fontSize'] as const) {
        if (!isFiniteNumber(raw[key])) errors.push({ path: `${path}.${key}`, message: `${key} must be finite` });
      }
      if (isFiniteNumber(raw.durationSec) && raw.durationSec < 0) {
        errors.push({ path: `${path}.durationSec`, message: 'durationSec must be >= 0' });
      }
      if (isFiniteNumber(raw.fontSize) && raw.fontSize <= 0) {
        errors.push({ path: `${path}.fontSize`, message: 'fontSize must be > 0' });
      }
      if (!isFiniteNumber(raw.decimals) || raw.decimals < 0 || raw.decimals > 6) {
        errors.push({ path: `${path}.decimals`, message: 'decimals must be between 0 and 6' });
      }
      if (typeof raw.color !== 'string') errors.push({ path: `${path}.color`, message: 'color must be a string' });
      if (raw.ease !== undefined && (typeof raw.ease !== 'string' || !VALID_EASINGS.has(raw.ease))) {
        errors.push({ path: `${path}.ease`, message: `Unknown easing: ${String(raw.ease)}` });
      }
      break;
    }
    case 'callout': {
      for (const key of ['targetX', 'targetY', 'labelX', 'labelY'] as const) {
        if (!isFiniteNumber(raw[key])) errors.push({ path: `${path}.${key}`, message: `${key} must be finite` });
      }
      if (typeof raw.text !== 'string') errors.push({ path: `${path}.text`, message: 'text must be a string' });
      if (typeof raw.color !== 'string') errors.push({ path: `${path}.color`, message: 'color must be a string' });
      if (raw.elbowStyle !== undefined && raw.elbowStyle !== 'angled' && raw.elbowStyle !== 'straight') {
        errors.push({ path: `${path}.elbowStyle`, message: 'elbowStyle must be angled or straight' });
      }
      if (raw.drawProgress !== undefined) validateAnimatableNumber(raw.drawProgress, `${path}.drawProgress`, errors);
      break;
    }
    case 'fx': {
      if (typeof raw.variant !== 'string' || !VALID_FX.has(raw.variant)) {
        errors.push({ path: `${path}.variant`, message: `Invalid FX variant: ${String(raw.variant)}` });
      }
      for (const key of ['x', 'y', 'radius', 'startSec', 'durationSec'] as const) {
        if (!isFiniteNumber(raw[key])) errors.push({ path: `${path}.${key}`, message: `${key} must be finite` });
      }
      if (isFiniteNumber(raw.radius) && raw.radius < 0) errors.push({ path: `${path}.radius`, message: 'radius must be >= 0' });
      if (isFiniteNumber(raw.durationSec) && raw.durationSec <= 0) errors.push({ path: `${path}.durationSec`, message: 'durationSec must be > 0' });
      if (typeof raw.color !== 'string') errors.push({ path: `${path}.color`, message: 'color must be a string' });
      if (raw.count !== undefined && (!isFiniteNumber(raw.count) || raw.count < 0)) {
        errors.push({ path: `${path}.count`, message: 'count must be >= 0' });
      }
      if (raw.seedOffset !== undefined && !isFiniteNumber(raw.seedOffset)) {
        errors.push({ path: `${path}.seedOffset`, message: 'seedOffset must be finite' });
      }
      break;
    }
    case 'image': {
      if (typeof raw.assetId !== 'string' || raw.assetId.trim().length === 0) {
        errors.push({ path: `${path}.assetId`, message: 'image assetId must be a non-empty string' });
      }
      if (!isFiniteNumber(raw.width) || raw.width <= 0 || raw.width > 1) {
        errors.push({ path: `${path}.width`, message: 'image width must be a normalized fraction in (0, 1]' });
      }
      if (!isFiniteNumber(raw.height) || raw.height <= 0 || raw.height > 1) {
        errors.push({ path: `${path}.height`, message: 'image height must be a normalized fraction in (0, 1]' });
      }
      if (raw.fit !== undefined && !['contain', 'cover', 'fill'].includes(String(raw.fit))) {
        errors.push({ path: `${path}.fit`, message: `Invalid image fit mode: ${String(raw.fit)}` });
      }
      if (raw.cornerRadius !== undefined && (!isFiniteNumber(raw.cornerRadius) || raw.cornerRadius < 0 || raw.cornerRadius > 1)) {
        errors.push({ path: `${path}.cornerRadius`, message: 'image cornerRadius must be between 0 and 1' });
      }
      break;
    }
    default:
      errors.push({ path: `${path}.type`, message: `Unknown layer type: ${String(raw.type)}` });
  }
}

/**
 * Pure lossless migration from SceneDocument v1 -> v2.
 * Preserves both single-scene and multi-scene (`scenes[]`) documents, containers,
 * camera specs, transitions, themes, and all 16 v1 layer types without mutating input.
 */
export function migrateSceneDocument(rawDoc: unknown): unknown {
  if (!isRecord(rawDoc)) return rawDoc;
  if (rawDoc.schemaVersion === 1) {
    return {
      ...rawDoc,
      schemaVersion: SCENE_SCHEMA_VERSION,
      ...(Array.isArray(rawDoc.layers) ? { layers: [...rawDoc.layers] } : {}),
      ...(Array.isArray(rawDoc.audioCues) ? { audioCues: [...rawDoc.audioCues] } : {}),
      ...(Array.isArray(rawDoc.scenes)
        ? {
            scenes: rawDoc.scenes.map((sc) =>
              isRecord(sc)
                ? {
                    ...sc,
                    ...(Array.isArray(sc.layers) ? { layers: [...sc.layers] } : {}),
                    ...(Array.isArray(sc.audioCues) ? { audioCues: [...sc.audioCues] } : {}),
                  }
                : sc,
            ),
          }
        : {}),
    };
  }
  return rawDoc;
}

function layerTreeHasV2Features(layers: readonly LayerSpec[] | undefined): boolean {
  if (!layers) return false;
  for (const layer of layers) {
    if (layer.type === 'image' || layer.visible === false) return true;
    if ((layer.type === 'group' || layer.type === 'stack') && layerTreeHasV2Features(layer.children)) {
      return true;
    }
  }
  return false;
}

/**
 * Returns true if the document uses any schema v2-only fields (image layers,
 * visible: false, masterVolume, or audioTracks).
 */
export function hasV2DocumentFeatures(doc: SceneDocument): boolean {
  if (doc.masterVolume !== undefined) return true;
  if (doc.audioTracks && doc.audioTracks.length > 0) return true;
  if (layerTreeHasV2Features(doc.layers)) return true;
  if (doc.scenes) {
    for (const sc of doc.scenes) {
      if (layerTreeHasV2Features(sc.layers)) return true;
    }
  }
  return false;
}

function validateAudioTracks(value: unknown, path: string, errors: ValidationError[]): void {
  if (!Array.isArray(value)) {
    errors.push({ path, message: 'audioTracks must be an array' });
    return;
  }
  value.forEach((track, i) => {
    const tPath = `${path}[${i}]`;
    if (!isRecord(track)) {
      errors.push({ path: tPath, message: 'Audio track must be an object' });
      return;
    }
    if (typeof track.id !== 'string' || track.id.trim().length === 0) {
      errors.push({ path: `${tPath}.id`, message: 'Audio track id must be a non-empty string' });
    }
    if (typeof track.assetId !== 'string' || track.assetId.trim().length === 0) {
      errors.push({ path: `${tPath}.assetId`, message: 'Audio track assetId must be a non-empty string' });
    }
    if (track.startSec !== undefined && (!isFiniteNumber(track.startSec) || track.startSec < 0)) {
      errors.push({ path: `${tPath}.startSec`, message: 'startSec must be >= 0' });
    }
    if (track.offsetSec !== undefined && (!isFiniteNumber(track.offsetSec) || track.offsetSec < 0)) {
      errors.push({ path: `${tPath}.offsetSec`, message: 'offsetSec must be >= 0' });
    }
    if (track.durationSec !== undefined && (!isFiniteNumber(track.durationSec) || track.durationSec <= 0)) {
      errors.push({ path: `${tPath}.durationSec`, message: 'durationSec must be > 0' });
    }
    if (track.volume !== undefined && (!isFiniteNumber(track.volume) || track.volume < 0 || track.volume > 1)) {
      errors.push({ path: `${tPath}.volume`, message: 'volume must be between 0 and 1' });
    }
    if (track.fadeInSec !== undefined && (!isFiniteNumber(track.fadeInSec) || track.fadeInSec < 0)) {
      errors.push({ path: `${tPath}.fadeInSec`, message: 'fadeInSec must be >= 0' });
    }
    if (track.fadeOutSec !== undefined && (!isFiniteNumber(track.fadeOutSec) || track.fadeOutSec < 0)) {
      errors.push({ path: `${tPath}.fadeOutSec`, message: 'fadeOutSec must be >= 0' });
    }
    if (track.loop !== undefined && typeof track.loop !== 'boolean') {
      errors.push({ path: `${tPath}.loop`, message: 'loop must be a boolean' });
    }
  });
}

export function validateSceneDocument(rawInput: unknown): ValidationResult {
  const errors: ValidationError[] = [];
  const input = migrateSceneDocument(rawInput);
  if (!isRecord(input)) {
    return { ok: false, errors: [{ path: '$', message: 'SceneDocument must be a JSON object' }] };
  }

  if (input.schemaVersion !== SCENE_SCHEMA_VERSION) {
    errors.push({
      path: 'schemaVersion',
      message: `Expected schemaVersion 1 or ${SCENE_SCHEMA_VERSION}, got ${String(input.schemaVersion)}`,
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
  const rawScenes = input.scenes;
  const hasScenes = rawScenes !== undefined;
  let sceneDuration = 0;
  if (hasScenes) {
    if (!Array.isArray(rawScenes) || rawScenes.length === 0) {
      errors.push({ path: 'scenes', message: 'scenes must be a non-empty array' });
    } else {
      rawScenes.forEach((scene, sceneIndex) => {
        const scenePath = `scenes[${sceneIndex}]`;
        if (!isRecord(scene)) {
          errors.push({ path: scenePath, message: 'Scene must be an object' });
          return;
        }
        if (typeof scene.id !== 'string' || scene.id.trim().length === 0) {
          errors.push({ path: `${scenePath}.id`, message: 'Scene id must be a non-empty string' });
        }
        if (scene.theme !== undefined && !VALID_THEMES.has(String(scene.theme))) {
          errors.push({ path: `${scenePath}.theme`, message: `Invalid theme: ${String(scene.theme)}` });
        }
        if (scene.hideCaptionBar !== undefined && typeof scene.hideCaptionBar !== 'boolean') {
          errors.push({ path: `${scenePath}.hideCaptionBar`, message: 'hideCaptionBar must be a boolean' });
        }
        if (!isFiniteNumber(scene.duration) || scene.duration <= 0) {
          errors.push({ path: `${scenePath}.duration`, message: 'duration must be > 0' });
        } else {
          sceneDuration += scene.duration;
        }
        if (!Array.isArray(scene.layers) || scene.layers.length === 0) {
          errors.push({ path: `${scenePath}.layers`, message: 'layers must be a non-empty array' });
        } else {
          scene.layers.forEach((layer, i) => validateLayer(layer, i, errors, `${scenePath}.layers`));
          validateLayerReferences(scene.layers, `${scenePath}.layers`, errors);
        }
        if (scene.header !== undefined) validateLayer(scene.header, 0, errors, `${scenePath}.header`);
        if (scene.caption !== undefined) validateLayer(scene.caption, 0, errors, `${scenePath}.caption`);
        if (scene.background !== undefined) {
          if (typeof scene.background === 'string') {
            if (scene.background.trim().length === 0) errors.push({ path: `${scenePath}.background`, message: 'background color must be non-empty' });
          } else {
            validateLayer(scene.background, 0, errors, `${scenePath}.background`);
          }
        }
        if (scene.audioCues !== undefined) validateAudioCues(scene.audioCues, `${scenePath}.audioCues`, errors);
        if (scene.transitionIn !== undefined) validateTransition(scene.transitionIn, `${scenePath}.transitionIn`, errors);
        if (scene.camera !== undefined && !isRecord(scene.camera)) {
          errors.push({ path: `${scenePath}.camera`, message: 'camera must be an object' });
        }
      });
    }
    if (sceneDuration > 300) errors.push({ path: 'scenes', message: 'Total scene duration must not exceed 300 seconds' });
    if (input.duration !== undefined) {
      if (!isFiniteNumber(input.duration) || input.duration <= 0 || input.duration > 300) {
        errors.push({ path: 'duration', message: 'duration must be between 0 and 300 seconds' });
      } else if (Math.abs(input.duration - sceneDuration) > 0.01) {
        errors.push({ path: 'duration', message: `duration must match scenes total (${sceneDuration})` });
      }
    }
  } else if (!isFiniteNumber(input.duration) || input.duration <= 0 || input.duration > 300) {
    errors.push({ path: 'duration', message: 'duration must be between 0 and 300 seconds' });
  }
  if (!isFiniteNumber(input.seed)) {
    errors.push({ path: 'seed', message: 'seed must be a finite number' });
  }
  if (input.theme !== undefined && !VALID_THEMES.has(String(input.theme))) {
    errors.push({ path: 'theme', message: `Invalid theme: ${String(input.theme)}` });
  }
  if (input.hideCaptionBar !== undefined && typeof input.hideCaptionBar !== 'boolean') {
    errors.push({ path: 'hideCaptionBar', message: 'hideCaptionBar must be a boolean' });
  }

  if (input.camera !== undefined) {
    if (!isRecord(input.camera)) {
      errors.push({ path: 'camera', message: 'camera must be an object' });
    } else {
      for (const k of ['x', 'y', 'zoom', 'rotation', 'tiltDeg'] as const) {
        if (input.camera[k] !== undefined) {
          validateAnimatableNumber(input.camera[k], `camera.${k}`, errors);
        }
      }
      if (input.camera.shake !== undefined) {
        const shake = input.camera.shake;
        if (!isRecord(shake)) {
          errors.push({ path: 'camera.shake', message: 'shake must be an object' });
        } else {
          for (const key of ['startSec', 'durationSec', 'amp'] as const) {
            if (!isFiniteNumber(shake[key])) errors.push({ path: `camera.shake.${key}`, message: `${key} must be finite` });
          }
          if (isFiniteNumber(shake.durationSec) && shake.durationSec < 0) {
            errors.push({ path: 'camera.shake.durationSec', message: 'durationSec must be >= 0' });
          }
          if (shake.freq !== undefined && (!isFiniteNumber(shake.freq) || shake.freq <= 0)) {
            errors.push({ path: 'camera.shake.freq', message: 'freq must be > 0' });
          }
        }
      }
    }
  }

  if (input.transitionIn !== undefined) {
    if (!isRecord(input.transitionIn)) {
      errors.push({ path: 'transitionIn', message: 'transitionIn must be an object' });
    } else {
      if (typeof input.transitionIn.type !== 'string' || !VALID_TRANSITIONS.has(input.transitionIn.type)) {
        errors.push({ path: 'transitionIn.type', message: `Invalid transition type: ${String(input.transitionIn.type)}` });
      }
      if (!isFiniteNumber(input.transitionIn.durationSec) || input.transitionIn.durationSec < 0) {
        errors.push({ path: 'transitionIn.durationSec', message: 'durationSec must be >= 0' });
      }
    }
  }

  if (input.masterVolume !== undefined && (!isFiniteNumber(input.masterVolume) || input.masterVolume < 0 || input.masterVolume > 1)) {
    errors.push({ path: 'masterVolume', message: 'masterVolume must be between 0 and 1' });
  }

  if (input.audioCues !== undefined || !hasScenes) {
    validateAudioCues(input.audioCues, 'audioCues', errors);
  }
  if (input.audioTracks !== undefined) {
    validateAudioTracks(input.audioTracks, 'audioTracks', errors);
  }

  if (input.layers !== undefined || !hasScenes) {
    if (!Array.isArray(input.layers) || (input.layers.length === 0 && !hasScenes)) {
      errors.push({ path: 'layers', message: 'layers must be a non-empty array' });
    } else if (Array.isArray(input.layers)) {
      input.layers.forEach((layer, i) => validateLayer(layer, i, errors));
      validateLayerReferences(input.layers, 'layers', errors);
    }
  }

  if (errors.length > 0) {
    return { ok: false, errors };
  }

  validateActiveFaceBudget(input, errors);
  if (errors.length > 0) return { ok: false, errors };

  const normalized = {
    ...input,
    duration: isFiniteNumber(input.duration) ? input.duration : sceneDuration,
    layers: Array.isArray(input.layers) ? input.layers : [],
    audioCues: Array.isArray(input.audioCues) ? input.audioCues : [],
  };
  return { ok: true, value: normalized as unknown as SceneDocument };
}

function validateActiveFaceBudget(input: Record<string, unknown>, errors: ValidationError[]): void {
  const hasScenes = Array.isArray(input.scenes);
  const sceneList = Array.isArray(input.scenes)
    ? input.scenes.filter(isRecord)
    : [{ id: input.id, duration: input.duration, layers: input.layers, transitionIn: input.transitionIn }];
  const fps = isFiniteNumber(input.fps) ? input.fps : 30;
  const faceCount = (layers: unknown[], time: number): number => {
    let total = 0;
    for (const raw of layers) {
      if (!isRecord(raw)) continue;
      if (raw.visible === false) continue;
      const start = isFiniteNumber(raw.startTime) ? raw.startTime : 0;
      const end = isFiniteNumber(raw.endTime) ? raw.endTime : Number.POSITIVE_INFINITY;
      if (time < start || time > end) continue;
      if (raw.type === 'solid25d') {
        const faces = projectConvexSolid({
          solid: raw.solid as 'box' | 'prism' | 'octahedron' | 'frustum',
          size: evalAnimatable(raw.size as AnimatableNumber, time, 140),
          heightRatio: isFiniteNumber(raw.heightRatio) ? raw.heightRatio : 1,
          rotX: evalAnimatable(raw.rotX as AnimatableNumber, time, 0),
          rotY: evalAnimatable(raw.rotY as AnimatableNumber, time, 0),
          rotZ: evalAnimatable(raw.rotZ as AnimatableNumber, time, 0),
          focalLength: isFiniteNumber(raw.focalLength) ? raw.focalLength : 900,
          lightDir: Array.isArray(raw.lightDir) ? raw.lightDir as [number, number, number] : [-0.38, -0.52, 0.76],
        }).faces.length;
        total += faces;
      } else if (raw.type === 'plane25d') {
        const divisions = isFiniteNumber(raw.gridDivisions) ? Math.min(20, raw.gridDivisions) : 6;
        total += divisions * divisions * 2;
      } else if ((raw.type === 'group' || raw.type === 'stack') && Array.isArray(raw.children)) {
        const childTime = time - (raw.type === 'group' && isFiniteNumber(raw.timeOffset) ? raw.timeOffset : 0);
        if (childTime >= 0) total += faceCount(raw.children, childTime);
      }
    }
    return total;
  };
  sceneList.forEach((scene, sceneIndex) => {
    if (!Array.isArray(scene.layers) || !isFiniteNumber(scene.duration) || scene.duration <= 0) return;
    let maximum = 0;
    const frameCount = Math.max(1, Math.ceil(scene.duration * fps));
    for (let frame = 0; frame <= frameCount; frame++) {
      maximum = Math.max(maximum, faceCount(scene.layers, Math.min(scene.duration, frame / fps)));
    }
    if (maximum > 350) {
      errors.push({ path: hasScenes ? `scenes[${sceneIndex}].layers` : 'layers', message: `Active projected 3D face count ${maximum} exceeds the 350-face limit` });
    }
  });
  if (!Array.isArray(input.scenes)) return;
  for (let i = 1; i < sceneList.length; i++) {
    const incoming = sceneList[i];
    const outgoing = sceneList[i - 1];
    if (!isRecord(incoming.transitionIn) || incoming.transitionIn.type === 'cut' ||
      !isFiniteNumber(incoming.transitionIn.durationSec)) continue;
    const outDur = isFiniteNumber(outgoing.duration) ? outgoing.duration : 0;
    const inDur = isFiniteNumber(incoming.duration) ? incoming.duration : 0;
    const overlap = Math.min(incoming.transitionIn.durationSec, outDur * 0.5, inDur * 0.5);
    if (overlap > 0 && Array.isArray(outgoing.layers) && Array.isArray(incoming.layers)) {
      const outgoingFaces = faceCount(outgoing.layers, outDur);
      let overlapMaximum = 0;
      const frames = Math.max(1, Math.ceil(overlap * fps));
      for (let frame = 0; frame <= frames; frame++) {
        overlapMaximum = Math.max(
          overlapMaximum,
          faceCount(incoming.layers, Math.min(overlap, frame / fps)),
        );
      }
      if (outgoingFaces + overlapMaximum > 350) {
        errors.push({ path: `scenes[${i}].transitionIn`, message: 'Transition overlap exceeds the 350-face limit' });
      }
    }
  }
}

function validateAudioCues(value: unknown, path: string, errors: ValidationError[]): void {
  if (!Array.isArray(value)) {
    errors.push({ path, message: 'audioCues must be an array' });
    return;
  }
  value.forEach((cue, i) => {
    if (!isRecord(cue)) {
      errors.push({ path: `${path}[${i}]`, message: 'Audio cue must be an object' });
      return;
    }
    if (!isFiniteNumber(cue.t) || cue.t < 0) errors.push({ path: `${path}[${i}].t`, message: 'Cue t must be >= 0' });
    if (typeof cue.kind !== 'string' || !VALID_CUES.has(cue.kind)) errors.push({ path: `${path}[${i}].kind`, message: `Invalid cue kind: ${String(cue.kind)}` });
  });
}

function validateTransition(value: unknown, path: string, errors: ValidationError[]): void {
  if (!isRecord(value)) {
    errors.push({ path, message: 'transitionIn must be an object' });
    return;
  }
  if (typeof value.type !== 'string' || !VALID_TRANSITIONS.has(value.type)) errors.push({ path: `${path}.type`, message: `Invalid transition type: ${String(value.type)}` });
  if (!isFiniteNumber(value.durationSec) || value.durationSec < 0) errors.push({ path: `${path}.durationSec`, message: 'durationSec must be >= 0' });
}

function validateLayerReferences(layers: unknown[], path: string, errors: ValidationError[]): void {
  const byId = new Map<string, { path: string }>();
  const edges = new Map<string, string>();
  const collect = (items: unknown[], parentPath: string) => {
    items.forEach((item, index) => {
      if (!isRecord(item) || typeof item.id !== 'string') return;
      const currentPath = `${parentPath}[${index}]`;
      if (byId.has(item.id)) errors.push({ path: `${currentPath}.id`, message: `Duplicate layer id "${item.id}"` });
      else byId.set(item.id, { path: currentPath });
      if (typeof item.attachTo === 'string') edges.set(item.id, item.attachTo);
      if ((item.type === 'group' || item.type === 'stack') && Array.isArray(item.children)) {
        collect(item.children, `${currentPath}.children`);
      }
    });
  };
  collect(layers, path);
  for (const [id, target] of edges) {
    if (!byId.has(target)) errors.push({ path: `${byId.get(id)?.path ?? path}.attachTo`, message: `Unknown attachTo layer "${target}"` });
  }
  const visiting = new Set<string>();
  const visited = new Set<string>();
  const visit = (id: string) => {
    if (visiting.has(id)) {
      errors.push({ path: `${byId.get(id)?.path ?? path}.attachTo`, message: 'attachTo relationship contains a cycle' });
      return;
    }
    if (visited.has(id)) return;
    visiting.add(id);
    const target = edges.get(id);
    if (target && byId.has(target)) visit(target);
    visiting.delete(id);
    visited.add(id);
  };
  for (const id of edges.keys()) visit(id);
}

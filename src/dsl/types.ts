import type {
  AudioCueSpec,
  BackgroundLayerSpec,
  CodeLanguage,
  ConvexSolidKind,
  EasingName,
  FxVariant,
  MockupLayerSpec,
  SceneDocument,
  ShapeKind,
  SpeechBubbleLayerSpec,
  StudioFontFamily,
  ThemeId,
  TransitionType,
  ValidationError,
} from '../core/schema';

export interface DslError {
  line: number;
  code: string;
  message: string;
  hint?: string;
}

export interface DslParseResult {
  ok: boolean;
  doc?: SceneDocument;
  errors: DslError[];
  schemaErrors: ValidationError[];
}

export interface ParsedDirectiveLine {
  line: number;
  keyword: string;
  positional: string[];
  attrs: Record<string, string>;
  raw: string;
}

export const DSL_THEMES: readonly ThemeId[] = [
  'dark_slate',
  'paper_editorial',
  'manga_ink',
  'terminal_dark',
  'warm_sunset',
];

export const DSL_BACKDROPS: readonly BackgroundLayerSpec['style'][] = [
  'solid',
  'linearGradient',
  'radialGradient',
  'paper_grid',
  'dot_matrix',
  'speed_lines',
  'gradient_mesh',
];

export const DSL_TRANSITIONS: readonly TransitionType[] = [
  'cut',
  'fade',
  'wipe_left',
  'wipe_up',
  'zoom_punch',
];

export const DSL_SHAPES: readonly ShapeKind[] = [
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
];

export const DSL_WAVE_MODES = ['sine', 'bars', 'pulse', 'area'] as const;

export const DSL_SOLIDS: readonly ConvexSolidKind[] = [
  'box',
  'prism',
  'octahedron',
  'frustum',
];

export const DSL_FX_VARIANTS: readonly FxVariant[] = [
  'pulse_rings',
  'starburst',
  'sparks',
  'scan_beam',
];

export const DSL_MOCKUP_DEVICES: readonly NonNullable<MockupLayerSpec['device']>[] = [
  'phone',
  'browser',
  'terminal_window',
  'card',
];

export const DSL_CODE_LANGUAGES: readonly CodeLanguage[] = [
  'ts',
  'js',
  'python',
  'json',
  'bash',
  'plain',
];

export const DSL_BUBBLE_STYLES: readonly NonNullable<SpeechBubbleLayerSpec['style']>[] = [
  'round',
  'manga',
  'thought',
  'shout',
];

export const DSL_TAIL_DIRECTIONS: readonly NonNullable<SpeechBubbleLayerSpec['tailDirection']>[] = [
  'bottom-left',
  'bottom-right',
  'top-left',
  'top-right',
  'left',
  'right',
  'none',
];

export const DSL_GAUGE_VARIANTS = ['arc', 'ring', 'bar'] as const;

export const DSL_AUDIO_CUES: readonly AudioCueSpec['kind'][] = [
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
];

export const DSL_FONTS: readonly StudioFontFamily[] = [
  'Space Grotesk',
  'Inter',
  'Noto Sans Bengali',
];

export const DSL_EASINGS: readonly EasingName[] = [
  'linear',
  'easeInQuad',
  'easeOutQuad',
  'easeInOutCubic',
  'easeOutQuart',
  'easeOutExpo',
  'easeInOutQuint',
  'easeOutBack',
];

export const DSL_ROLES = ['content', 'decoration', 'footer'] as const;

export const DSL_IMAGE_FITS = ['contain', 'cover', 'fill'] as const;

export const DSL_ENTER_PRESETS = [
  'pop',
  'slide_up',
  'slide_down',
  'slide_left',
  'slide_right',
  'fade',
  'zoom',
] as const;

export type DslEnterPreset = (typeof DSL_ENTER_PRESETS)[number];

export const DSL_EXIT_PRESETS = ['fade', 'pop', 'slide_down', 'slide_up'] as const;

export type DslExitPreset = (typeof DSL_EXIT_PRESETS)[number];

export { DSL_ICONS, type IconName } from '../core/icons';


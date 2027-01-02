import {
  SCENE_SCHEMA_VERSION,
  validateSceneDocument,
  type AudioCueSpec,
  type AudioTrackSpec,
  type BackgroundLayerSpec,
  type CameraSpec,
  type GroupLayerSpec,
  type LayerSpec,
  type SceneDocument,
  type SceneSegment,
  type StackLayerSpec,
  type TextLayerSpec,
  type ThemeId,
} from '../core/schema';
import { getThemeTokens } from '../core/themes';
import { buildBackgroundSpec, buildLayerFromDirective } from './layerBuilders';
import { parseDirectiveLine, stripOuterCodeFences } from './lexer';
import {
  DSL_AUDIO_CUES,
  DSL_BACKDROPS,
  DSL_THEMES,
  DSL_TRANSITIONS,
  type DslError,
  type DslParseResult,
  type ParsedDirectiveLine,
} from './types';
import {
  parseAnimatableCoord,
  parseAnimatableSpec,
  parseBool,
  parseEnumValue,
  parseFiniteNum,
  parseNormalizedCoord,
  parseNormalizedFraction,
  parseStyleProps,
  pickAttr,
  scaleAnimatableValue,
} from './valueParsers';

interface MutableScene {
  id: string;
  duration: number;
  theme?: ThemeId;
  hideCaptionBar?: boolean;
  background?: BackgroundLayerSpec;
  camera?: CameraSpec;
  transitionIn?: SceneSegment['transitionIn'];
  header?: TextLayerSpec;
  caption?: TextLayerSpec;
  audioCues: AudioCueSpec[];
  layers: LayerSpec[];
  line: number;
}

interface OpenContainer {
  kind: 'group' | 'stack';
  line: number;
  layer: GroupLayerSpec | StackLayerSpec;
}

const LAYER_KEYWORDS = new Set([
  'TEXT',
  'SHAPE',
  'WAVE',
  'RIG',
  'PLANE25D',
  'SOLID25D',
  'COUNTER',
  'CALLOUT',
  'FX',
  'MOCKUP',
  'CODE_BLOCK',
  'SPEECH_BUBBLE',
  'GAUGE',
  'SPLIT_COMPARE',
  'IMAGE',
  'ICON',
]);

function slugifyId(text: string, fallback: string): string {
  const slug = text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40);
  return slug || fallback;
}

function buildSceneHeader(
  text: string,
  sceneId: string,
  duration: number,
  width: number,
  height: number,
  theme?: ThemeId,
): TextLayerSpec {
  const tokens = getThemeTokens(theme ?? 'dark_slate');
  const isPortrait = height > width;
  return {
    id: `${sceneId}-header`,
    type: 'text',
    startTime: 0,
    endTime: duration,
    transform: {
      x: Math.round(width * 0.5),
      y: Math.round(height * (isPortrait ? 0.095 : 0.1)),
    },
    text,
    fontFamily: 'Space Grotesk',
    fontSize: Math.round(Math.min(width, height) * (isPortrait ? 0.048 : 0.046)),
    fontWeight: 700,
    color: tokens.text,
    maxWidth: Math.round(width * 0.84),
    align: 'center',
  };
}

function buildSceneCaption(
  text: string,
  sceneId: string,
  duration: number,
  width: number,
  height: number,
  theme?: ThemeId,
): TextLayerSpec {
  const tokens = getThemeTokens(theme ?? 'dark_slate');
  const isPortrait = height > width;
  return {
    id: `${sceneId}-caption`,
    type: 'text',
    role: 'footer',
    startTime: 0,
    endTime: duration,
    transform: {
      x: Math.round(width * 0.5),
      y: Math.round(height * (isPortrait ? 0.905 : 0.9)),
    },
    text,
    fontFamily: 'Inter',
    fontSize: Math.round(Math.min(width, height) * (isPortrait ? 0.032 : 0.031)),
    fontWeight: 600,
    color: tokens.text,
    maxWidth: Math.round(width * 0.86),
    align: 'center',
    backdropColor: tokens.caption,
    backdropPadding: 18,
    backdropRadius: 14,
  };
}

function parseCameraDirective(
  dir: ParsedDirectiveLine,
  width: number,
  height: number,
  duration: number,
  errors: DslError[],
): CameraSpec {
  const { attrs, line } = dir;
  const camera: CameraSpec = {};
  const xRaw = pickAttr(attrs, 'x');
  const yRaw = pickAttr(attrs, 'y');
  const zoomRaw = pickAttr(attrs, 'zoom');
  const rotRaw = pickAttr(attrs, 'rotation', 'rot');
  const tiltRaw = pickAttr(attrs, 'tiltdeg', 'tilt');
  const shakeRaw = pickAttr(attrs, 'shake');

  if (xRaw !== undefined) {
    const xNorm = parseAnimatableCoord(xRaw, 'camera.x', line, errors, 0, 0, duration, true);
    camera.x = scaleAnimatableValue(xNorm, width);
  }
  if (yRaw !== undefined) {
    const yNorm = parseAnimatableCoord(yRaw, 'camera.y', line, errors, 0, 0, duration, true);
    camera.y = scaleAnimatableValue(yNorm, height);
  }
  if (zoomRaw !== undefined) {
    camera.zoom = parseAnimatableSpec(zoomRaw, 'camera.zoom', line, errors, 1, 0, duration);
  }
  if (rotRaw !== undefined) {
    const degAnim = parseAnimatableSpec(rotRaw, 'camera.rotation', line, errors, 0, 0, duration);
    camera.rotation = scaleAnimatableValue(degAnim, Math.PI / 180);
  }
  if (tiltRaw !== undefined) {
    camera.tiltDeg = parseAnimatableSpec(tiltRaw, 'camera.tiltDeg', line, errors, 0, 0, duration);
  }
  if (shakeRaw !== undefined) {
    const parts = shakeRaw.split(/[|,]/).map((p) => p.trim()).filter(Boolean);
    const startSec = parseFiniteNum(parts[0], 'camera.shake.startSec', line, errors, 0);
    const durationSec = Math.max(0, parseFiniteNum(parts[1], 'camera.shake.durationSec', line, errors, 0.4));
    const ampRaw = parseFiniteNum(parts[2], 'camera.shake.amp', line, errors, 0.012);
    const amp = ampRaw <= 1 ? ampRaw * Math.min(width, height) : ampRaw;
    const freq = parts[3] !== undefined ? Math.max(1, parseFiniteNum(parts[3], 'camera.shake.freq', line, errors, 16)) : 16;
    camera.shake = { startSec, durationSec, amp, freq };
  }
  return camera;
}

function parseSfxDirective(
  dir: ParsedDirectiveLine,
  errors: DslError[],
): AudioCueSpec {
  const { positional, attrs, line } = dir;
  let tRaw = pickAttr(attrs, 't', 'at', 'time');
  let kindRaw = pickAttr(attrs, 'kind', 'type', 'cue');

  for (const token of positional) {
    if (tRaw === undefined && /^-?\d+(\.\d+)?s?$/i.test(token)) {
      tRaw = token;
    } else if (kindRaw === undefined) {
      kindRaw = token;
    }
  }

  const t = parseFiniteNum(tRaw, 'SFX.t', line, errors, 0);
  if (t < 0) {
    errors.push({
      line,
      code: 'DSL_INVALID_TIME',
      message: `SFX time (${t}) must be >= 0`,
      hint: 'Use a non-negative timestamp in seconds (e.g. t=0.25).',
    });
  }

  const kind = parseEnumValue(kindRaw, DSL_AUDIO_CUES, 'SFX kind', line, errors, 'pop');
  const gainRaw = pickAttr(attrs, 'volume', 'gain', 'vol');
  const pitchRaw = pickAttr(attrs, 'pitch', 'pitchhz', 'hz');

  const cue: AudioCueSpec = {
    t: Math.max(0, t),
    kind,
  };
  if (gainRaw !== undefined) {
    cue.gain = parseNormalizedFraction(gainRaw, 'SFX volume', line, errors, 0.4, true);
  }
  if (pitchRaw !== undefined) {
    const hz = parseFiniteNum(pitchRaw, 'SFX pitch', line, errors, 440);
    if (hz > 0) cue.pitchHz = hz;
  }
  return cue;
}

/**
 * Forgiving Pseudocode DSL parser compiling into SceneDocument IR v1.
 * Collects all line-numbered errors rather than failing on the first error.
 */
export function parseDsl(source: string): DslParseResult {
  const errors: DslError[] = [];
  const stripped = stripOuterCodeFences(source);

  let width = 1080;
  let height = 1920;
  let fps = 30;
  let seed = 104729;
  let title = 'Untitled DSL Project';
  let docId = 'dsl-scene';
  let description: string | undefined;
  let docDuration: number | undefined;
  let docTheme: ThemeId | undefined;
  let docHideCaptionBar: boolean | undefined;
  let docMasterVolume: number | undefined;
  let docCamera: CameraSpec | undefined;

  const scenes: MutableScene[] = [];
  const topLayers: LayerSpec[] = [];
  const topAudioCues: AudioCueSpec[] = [];
  const audioTracks: AudioTrackSpec[] = [];
  let currentScene: MutableScene | null = null;
  let openContainers: OpenContainer[] = [];

  let idCounter = 0;
  const nextId = (prefix: string) => `${prefix}-${++idCounter}`;

  const closeOpenContainers = (reasonLine: number) => {
    while (openContainers.length > 0) {
      const unclosed = openContainers.pop()!;
      errors.push({
        line: unclosed.line,
        code: 'DSL_UNCLOSED_BLOCK',
        message: `Unclosed ${unclosed.kind.toUpperCase()} opened at line ${unclosed.line} (reached line ${reasonLine})`,
        hint: `Add END_${unclosed.kind.toUpperCase()} to close the block.`,
      });
    }
  };

  const pushLayer = (layer: LayerSpec) => {
    if (openContainers.length > 0) {
      openContainers[openContainers.length - 1].layer.children.push(layer);
    } else if (currentScene) {
      currentScene.layers.push(layer);
    } else {
      topLayers.push(layer);
    }
  };

  for (let idx = 0; idx < stripped.length; idx++) {
    const entry = stripped[idx];
    const dir = parseDirectiveLine(entry.line, entry.text);
    if (!dir) continue;

    const { keyword, positional, attrs, line } = dir;

    if (keyword === 'VIDEO') {
      const dimToken = positional.find((tok) => /^\d+x\d+$/i.test(tok) || tok === '9:16' || tok === '16:9')
        ?? pickAttr(attrs, 'size', 'aspect', 'resolution');
      if (dimToken) {
        if (dimToken === '9:16') {
          width = 1080;
          height = 1920;
        } else if (dimToken === '16:9') {
          width = 1920;
          height = 1080;
        } else {
          const match = /^(\d+)x(\d+)$/i.exec(dimToken);
          if (match) {
            width = Number(match[1]);
            height = Number(match[2]);
          } else {
            errors.push({
              line,
              code: 'DSL_INVALID_RESOLUTION',
              message: `Invalid VIDEO resolution "${dimToken}"`,
              hint: 'Use 1080x1920, 1920x1080, 9:16, or 16:9.',
            });
          }
        }
      }
      const wAttr = pickAttr(attrs, 'width');
      const hAttr = pickAttr(attrs, 'height');
      if (wAttr) width = Math.round(parseFiniteNum(wAttr, 'VIDEO.width', line, errors, width));
      if (hAttr) height = Math.round(parseFiniteNum(hAttr, 'VIDEO.height', line, errors, height));

      const titlePos = positional.find((tok) => tok !== dimToken);
      const nextTitle = pickAttr(attrs, 'title') ?? titlePos;
      if (nextTitle) {
        title = nextTitle;
        docId = slugifyId(nextTitle, 'dsl-scene');
      }
      if (pickAttr(attrs, 'id')) docId = pickAttr(attrs, 'id')!;
      if (pickAttr(attrs, 'description', 'desc')) description = pickAttr(attrs, 'description', 'desc');
      if (pickAttr(attrs, 'fps')) fps = parseFiniteNum(pickAttr(attrs, 'fps'), 'VIDEO.fps', line, errors, 30);
      if (pickAttr(attrs, 'duration', 'dur')) {
        docDuration = parseFiniteNum(pickAttr(attrs, 'duration', 'dur'), 'VIDEO.duration', line, errors, 6);
      }
      if (pickAttr(attrs, 'seed')) seed = Math.round(parseFiniteNum(pickAttr(attrs, 'seed'), 'VIDEO.seed', line, errors, seed));
      if (pickAttr(attrs, 'theme')) {
        docTheme = parseEnumValue(pickAttr(attrs, 'theme'), DSL_THEMES, 'theme', line, errors, 'dark_slate');
      }
      if (pickAttr(attrs, 'hidecaptionbar', 'hidecaption')) {
        docHideCaptionBar = parseBool(pickAttr(attrs, 'hidecaptionbar', 'hidecaption'), 'hideCaptionBar', line, errors);
      }
      if (pickAttr(attrs, 'mastervolume', 'volume')) {
        docMasterVolume = parseNormalizedFraction(pickAttr(attrs, 'mastervolume', 'volume'), 'masterVolume', line, errors, 1, true);
      }
      continue;
    }

    if (keyword === 'SCENE') {
      closeOpenContainers(line);
      const sceneTitle = positional[0] ?? pickAttr(attrs, 'title', 'name') ?? `Scene ${scenes.length + 1}`;
      const sceneId = pickAttr(attrs, 'id') ?? `${slugifyId(sceneTitle, `scene-${scenes.length + 1}`)}-${scenes.length + 1}`;
      const duration = parseFiniteNum(pickAttr(attrs, 'duration', 'dur', 'd'), 'SCENE.duration', line, errors, 3.0);
      if (duration <= 0) {
        errors.push({
          line,
          code: 'DSL_INVALID_DURATION',
          message: `SCENE duration (${duration}) must be > 0`,
          hint: 'Specify duration in seconds, e.g. duration=3.0.',
        });
      }

      const sceneTheme = pickAttr(attrs, 'theme')
        ? parseEnumValue(pickAttr(attrs, 'theme'), DSL_THEMES, 'theme', line, errors, docTheme ?? 'dark_slate')
        : docTheme;
      const hideCaptionBar = pickAttr(attrs, 'hidecaptionbar', 'hidecaption') !== undefined
        ? parseBool(pickAttr(attrs, 'hidecaptionbar', 'hidecaption'), 'hideCaptionBar', line, errors)
        : undefined;

      const backdropRaw = pickAttr(attrs, 'backdrop', 'background', 'bg');
      const colorsRaw = pickAttr(attrs, 'colors', 'color');
      const parallaxRaw = pickAttr(attrs, 'parallax');
      let background: BackgroundLayerSpec | undefined;
      if (backdropRaw !== undefined) {
        if (backdropRaw.startsWith('#') || backdropRaw.startsWith('rgb')) {
          background = buildBackgroundSpec('solid', backdropRaw, parallaxRaw, sceneId, Math.max(0.1, duration), sceneTheme, line, errors);
        } else {
          background = buildBackgroundSpec(backdropRaw, colorsRaw, parallaxRaw, sceneId, Math.max(0.1, duration), sceneTheme, line, errors);
        }
      }

      const transitionRaw = pickAttr(attrs, 'transition', 'transitionin');
      let transitionIn: SceneSegment['transitionIn'];
      if (transitionRaw !== undefined) {
        const type = parseEnumValue(transitionRaw, DSL_TRANSITIONS, 'transition', line, errors, 'fade');
        const tdDefault = type === 'cut' ? 0 : 0.4;
        const durationSec = Math.max(0, parseFiniteNum(pickAttr(attrs, 'transitionduration', 'td'), 'transitionDuration', line, errors, tdDefault));
        transitionIn = { type, durationSec };
      }

      const headerText = pickAttr(attrs, 'header');
      const captionText = pickAttr(attrs, 'caption');

      const nextScene: MutableScene = {
        id: sceneId,
        duration: Math.max(0.1, duration),
        ...(sceneTheme ? { theme: sceneTheme } : {}),
        ...(hideCaptionBar !== undefined ? { hideCaptionBar } : {}),
        ...(background ? { background } : {}),
        ...(transitionIn ? { transitionIn } : {}),
        ...(headerText ? { header: buildSceneHeader(headerText, sceneId, Math.max(0.1, duration), width, height, sceneTheme) } : {}),
        ...(captionText ? { caption: buildSceneCaption(captionText, sceneId, Math.max(0.1, duration), width, height, sceneTheme) } : {}),
        audioCues: [],
        layers: [],
        line,
      };
      scenes.push(nextScene);
      currentScene = nextScene;
      continue;
    }

    if (keyword === 'BACKGROUND' || keyword === 'BACKDROP') {
      const styleRaw = positional[0] ?? pickAttr(attrs, 'style', 'backdrop', 'kind') ?? 'solid';
      const colorsRaw = pickAttr(attrs, 'colors', 'color');
      const parallaxRaw = pickAttr(attrs, 'parallax');
      const dur = currentScene ? currentScene.duration : (docDuration ?? 6);
      const bg = buildBackgroundSpec(
        styleRaw,
        colorsRaw,
        parallaxRaw,
        currentScene ? currentScene.id : docId,
        dur,
        currentScene?.theme ?? docTheme,
        line,
        errors,
      );
      if (currentScene) {
        currentScene.background = bg;
      } else {
        pushLayer(bg);
      }
      continue;
    }

    if (keyword === 'CAMERA') {
      const dur = currentScene ? currentScene.duration : (docDuration ?? 6);
      const cam = parseCameraDirective(dir, width, height, dur, errors);
      if (currentScene) currentScene.camera = cam;
      else docCamera = cam;
      continue;
    }

    if (keyword === 'SFX') {
      const cue = parseSfxDirective(dir, errors);
      if (currentScene) currentScene.audioCues.push(cue);
      else topAudioCues.push(cue);
      continue;
    }

    if (keyword === 'AUDIO_TRACK') {
      const assetId = pickAttr(attrs, 'asset', 'assetid', 'src') ?? positional[0];
      if (!assetId || assetId.trim().length === 0) {
        errors.push({
          line,
          code: 'DSL_MISSING_ATTR',
          message: 'AUDIO_TRACK directive requires an asset id (e.g. AUDIO_TRACK asset=bgm volume=0.35 loop=true)',
          hint: 'Pass asset=<id> matching an audio file uploaded in the Assets drawer.',
        });
      }
      const trackId = pickAttr(attrs, 'id') ?? nextId('track');
      const localStart = parseFiniteNum(pickAttr(attrs, 'start', 'startsec'), 'AUDIO_TRACK.startSec', line, errors, 0);
      const sceneOffset = currentScene
        ? scenes.slice(0, scenes.length - 1).reduce((sum, sc) => sum + sc.duration, 0)
        : 0;
      const startSec = Math.max(0, Number((sceneOffset + localStart).toFixed(4)));
      const offsetRaw = pickAttr(attrs, 'offset', 'offsetsec');
      const durationRaw = pickAttr(attrs, 'duration', 'durationsec', 'dur');
      const volumeRaw = pickAttr(attrs, 'volume', 'vol', 'gain');
      const fadeInRaw = pickAttr(attrs, 'fadein', 'fadeinsec');
      const fadeOutRaw = pickAttr(attrs, 'fadeout', 'fadeoutsec');
      const loopRaw = pickAttr(attrs, 'loop');

      const track: AudioTrackSpec = {
        id: trackId,
        assetId: assetId?.trim() || 'missing-audio',
        startSec,
        ...(offsetRaw !== undefined ? { offsetSec: Math.max(0, parseFiniteNum(offsetRaw, 'AUDIO_TRACK.offsetSec', line, errors, 0)) } : {}),
        ...(durationRaw !== undefined ? { durationSec: Math.max(0.05, parseFiniteNum(durationRaw, 'AUDIO_TRACK.durationSec', line, errors, 1)) } : {}),
        ...(volumeRaw !== undefined ? { volume: parseNormalizedFraction(volumeRaw, 'AUDIO_TRACK.volume', line, errors, 0.5, true) } : {}),
        ...(fadeInRaw !== undefined ? { fadeInSec: Math.max(0, parseFiniteNum(fadeInRaw, 'AUDIO_TRACK.fadeInSec', line, errors, 0)) } : {}),
        ...(fadeOutRaw !== undefined ? { fadeOutSec: Math.max(0, parseFiniteNum(fadeOutRaw, 'AUDIO_TRACK.fadeOutSec', line, errors, 0)) } : {}),
        ...(loopRaw !== undefined ? { loop: parseBool(loopRaw, 'AUDIO_TRACK.loop', line, errors, false) } : {}),
      };
      audioTracks.push(track);
      continue;
    }

    if (keyword === 'GROUP') {
      const depth = openContainers.length;
      if (depth >= 4) {
        errors.push({
          line,
          code: 'DSL_NESTING_DEPTH',
          message: 'GROUP/STACK nesting depth cannot exceed 4 levels',
          hint: 'Flatten nested containers so maximum nesting depth is <= 4.',
        });
      }
      const id = pickAttr(attrs, 'id') ?? nextId('group');
      const dur = currentScene ? currentScene.duration : (docDuration ?? 6);
      const parentKind = depth > 0 ? openContainers[depth - 1].kind : undefined;
      const defaultPos = parentKind === 'stack' ? 0 : 0.5;
      const x = parseAnimatableCoord(pickAttr(attrs, 'x'), 'GROUP.x', line, errors, defaultPos, 0, dur, depth > 0);
      const y = parseAnimatableCoord(pickAttr(attrs, 'y'), 'GROUP.y', line, errors, defaultPos, 0, dur, depth > 0);
      const wRaw = pickAttr(attrs, 'w', 'width');
      const hRaw = pickAttr(attrs, 'h', 'height');
      const clipBool = parseBool(pickAttr(attrs, 'clip'), 'GROUP.clip', line, errors);
      const clipRadiusRaw = pickAttr(attrs, 'clipradius');
      const scaleRaw = pickAttr(attrs, 'scale');
      const rotRaw = pickAttr(attrs, 'rotation', 'rot');
      const opacityRaw = pickAttr(attrs, 'opacity');
      const timeOffsetRaw = pickAttr(attrs, 'timeoffset', 'offset');
      const startRaw = pickAttr(attrs, 'start', 'starttime');
      const endRaw = pickAttr(attrs, 'end', 'endtime');

      const w = wRaw !== undefined ? parseNormalizedFraction(wRaw, 'GROUP.width', line, errors, 0.8) : (clipBool || clipRadiusRaw ? 0.8 : undefined);
      const h = hRaw !== undefined ? parseNormalizedFraction(hRaw, 'GROUP.height', line, errors, 0.5) : (clipBool || clipRadiusRaw ? 0.5 : undefined);
      const clip = clipRadiusRaw !== undefined
        ? { radius: parseNormalizedFraction(clipRadiusRaw, 'GROUP.clipRadius', line, errors, 0.03, true) }
        : clipBool;

      const visible = parseBool(pickAttr(attrs, 'visible'), 'GROUP.visible', line, errors);
      const groupLayer: GroupLayerSpec = {
        id,
        type: 'group',
        ...(visible !== undefined ? { visible } : {}),
        ...(startRaw !== undefined ? { startTime: Math.max(0, parseFiniteNum(startRaw, 'GROUP.start', line, errors, 0)) } : {}),
        ...(endRaw !== undefined ? { endTime: parseFiniteNum(endRaw, 'GROUP.end', line, errors, dur) } : {}),
        x,
        y,
        ...(w !== undefined ? { width: w } : {}),
        ...(h !== undefined ? { height: h } : {}),
        ...(scaleRaw !== undefined ? { scale: parseAnimatableSpec(scaleRaw, 'GROUP.scale', line, errors, 1, 0, dur) } : {}),
        ...(rotRaw !== undefined ? { rotation: parseAnimatableSpec(rotRaw, 'GROUP.rotation', line, errors, 0, 0, dur) } : {}),
        ...(opacityRaw !== undefined ? { opacity: parseAnimatableSpec(opacityRaw, 'GROUP.opacity', line, errors, 1, 0, dur, { min: 0, max: 1, hint: 'Opacity must be between 0 and 1.' }) } : {}),
        ...(timeOffsetRaw !== undefined ? { timeOffset: Math.max(0, parseFiniteNum(timeOffsetRaw, 'GROUP.timeOffset', line, errors, 0)) } : {}),
        ...(clip !== undefined ? { clip } : {}),
        ...parseStyleProps(attrs, line, errors),
        children: [],
      };
      pushLayer(groupLayer);
      openContainers.push({ kind: 'group', line, layer: groupLayer });
      continue;
    }

    if (keyword === 'END_GROUP') {
      if (openContainers.length === 0 || openContainers[openContainers.length - 1].kind !== 'group') {
        errors.push({
          line,
          code: 'DSL_UNMATCHED_END',
          message: 'END_GROUP has no matching GROUP',
          hint: 'Open a GROUP before calling END_GROUP.',
        });
      } else {
        openContainers.pop();
      }
      continue;
    }

    if (keyword === 'STACK') {
      const depth = openContainers.length;
      if (depth >= 4) {
        errors.push({
          line,
          code: 'DSL_NESTING_DEPTH',
          message: 'GROUP/STACK nesting depth cannot exceed 4 levels',
          hint: 'Flatten nested containers so maximum nesting depth is <= 4.',
        });
      }
      const id = pickAttr(attrs, 'id') ?? nextId('stack');
      const dur = currentScene ? currentScene.duration : (docDuration ?? 6);
      const parentKind = depth > 0 ? openContainers[depth - 1].kind : undefined;
      const defaultPos = parentKind === 'stack' ? 0 : 0.5;
      const direction = parseEnumValue(positional[0] ?? pickAttr(attrs, 'direction', 'dir'), ['row', 'column'] as const, 'STACK direction', line, errors, 'column');
      const x = parseNormalizedCoord(pickAttr(attrs, 'x'), 'STACK.x', line, errors, defaultPos, depth > 0);
      const y = parseNormalizedCoord(pickAttr(attrs, 'y'), 'STACK.y', line, errors, defaultPos, depth > 0);
      const w = parseNormalizedFraction(pickAttr(attrs, 'w', 'width'), 'STACK.width', line, errors, 0.84);
      const h = parseNormalizedFraction(pickAttr(attrs, 'h', 'height'), 'STACK.height', line, errors, 0.52);
      const gap = pickAttr(attrs, 'gap') !== undefined
        ? parseNormalizedFraction(pickAttr(attrs, 'gap'), 'STACK.gap', line, errors, 0.03, true)
        : 0.03;
      const paddingRaw = pickAttr(attrs, 'padding', 'pad');
      let padding: number | [number, number] | undefined;
      if (paddingRaw !== undefined) {
        const parts = paddingRaw.split(/[|,]/).map((p) => p.trim()).filter(Boolean);
        if (parts.length >= 2) {
          padding = [
            parseNormalizedFraction(parts[0], 'STACK.paddingX', line, errors, 0.02, true),
            parseNormalizedFraction(parts[1], 'STACK.paddingY', line, errors, 0.02, true),
          ];
        } else {
          padding = parseNormalizedFraction(parts[0], 'STACK.padding', line, errors, 0.02, true);
        }
      }
      const align = pickAttr(attrs, 'align') !== undefined
        ? parseEnumValue(pickAttr(attrs, 'align'), ['start', 'center', 'end', 'stretch'] as const, 'STACK.align', line, errors, 'center')
        : 'center';
      const justify = pickAttr(attrs, 'justify') !== undefined
        ? parseEnumValue(pickAttr(attrs, 'justify'), ['start', 'center', 'end', 'space-between'] as const, 'STACK.justify', line, errors, 'center')
        : 'center';
      const wrap = parseBool(pickAttr(attrs, 'wrap'), 'STACK.wrap', line, errors);
      const clip = parseBool(pickAttr(attrs, 'clip'), 'STACK.clip', line, errors);
      const opacityRaw = pickAttr(attrs, 'opacity');
      const startRaw = pickAttr(attrs, 'start', 'starttime');
      const endRaw = pickAttr(attrs, 'end', 'endtime');

      const visible = parseBool(pickAttr(attrs, 'visible'), 'STACK.visible', line, errors);
      const stackLayer: StackLayerSpec = {
        id,
        type: 'stack',
        ...(visible !== undefined ? { visible } : {}),
        ...(startRaw !== undefined ? { startTime: Math.max(0, parseFiniteNum(startRaw, 'STACK.start', line, errors, 0)) } : {}),
        ...(endRaw !== undefined ? { endTime: parseFiniteNum(endRaw, 'STACK.end', line, errors, dur) } : {}),
        x,
        y,
        width: w,
        height: h,
        direction,
        gap,
        ...(padding !== undefined ? { padding } : {}),
        align,
        justify,
        ...(wrap !== undefined ? { wrap } : {}),
        ...(clip !== undefined ? { clip } : {}),
        ...(opacityRaw !== undefined ? { opacity: parseAnimatableSpec(opacityRaw, 'STACK.opacity', line, errors, 1, 0, dur, { min: 0, max: 1, hint: 'Opacity must be between 0 and 1.' }) } : {}),
        ...parseStyleProps(attrs, line, errors),
        children: [],
      };
      pushLayer(stackLayer);
      openContainers.push({ kind: 'stack', line, layer: stackLayer });
      continue;
    }

    if (keyword === 'END_STACK') {
      if (openContainers.length === 0 || openContainers[openContainers.length - 1].kind !== 'stack') {
        errors.push({
          line,
          code: 'DSL_UNMATCHED_END',
          message: 'END_STACK has no matching STACK',
          hint: 'Open a STACK before calling END_STACK.',
        });
      } else {
        openContainers.pop();
      }
      continue;
    }

    if (LAYER_KEYWORDS.has(keyword)) {
      let fencedCode: string | undefined;
      if (keyword === 'CODE_BLOCK') {
        // Check if the next non-blank line begins a fenced code block (```...)
        let peek = idx + 1;
        while (peek < stripped.length && stripped[peek].text.trim() === '') peek++;
        if (peek < stripped.length && /^```/.test(stripped[peek].text.trim())) {
          const openFenceLine = stripped[peek].line;
          const codeLines: string[] = [];
          let closed = false;
          let scan = peek + 1;
          for (; scan < stripped.length; scan++) {
            if (/^```\s*$/.test(stripped[scan].text.trim())) {
              closed = true;
              break;
            }
            codeLines.push(stripped[scan].text);
          }
          if (!closed) {
            errors.push({
              line: openFenceLine,
              code: 'DSL_UNCLOSED_CODE_BLOCK',
              message: `Unclosed fenced code block starting at line ${openFenceLine}`,
              hint: 'Add a closing ``` line after the CODE_BLOCK snippet.',
            });
            idx = stripped.length - 1;
          } else {
            idx = scan;
          }
          fencedCode = codeLines.join('\n');
        }
      }

      const sceneDuration = currentScene ? currentScene.duration : (docDuration ?? 6);
      const parentContainerKind = openContainers.length > 0 ? openContainers[openContainers.length - 1].kind : undefined;
      const layer = buildLayerFromDirective(
        dir,
        {
          stageWidth: width,
          stageHeight: height,
          sceneDuration,
          theme: currentScene?.theme ?? docTheme,
          inContainer: openContainers.length > 0,
          containerKind: parentContainerKind,
          nextId,
          errors,
        },
        fencedCode,
      );
      if (layer) pushLayer(layer);
      continue;
    }

    errors.push({
      line,
      code: 'DSL_UNKNOWN_DIRECTIVE',
      message: `Unknown directive "${keyword}"`,
      hint: `Use VIDEO, SCENE, BACKGROUND (${DSL_BACKDROPS.join('/')}), CAMERA, SFX, AUDIO_TRACK, GROUP/END_GROUP, STACK/END_STACK, or a layer directive (TEXT, SHAPE, WAVE, RIG, PLANE25D, SOLID25D, COUNTER, CALLOUT, FX, MOCKUP, CODE_BLOCK, SPEECH_BUBBLE, GAUGE, SPLIT_COMPARE, IMAGE).`,
    });
  }

  closeOpenContainers(stripped.length > 0 ? stripped[stripped.length - 1].line : 1);

  let doc: SceneDocument;
  if (scenes.length > 0) {
    // Ensure every scene has at least one layer if it only declared a background/header/caption
    const compiledScenes: SceneSegment[] = scenes.map((sc) => {
      if (sc.layers.length === 0) {
        errors.push({
          line: sc.line,
          code: 'DSL_EMPTY_SCENE',
          message: `Scene "${sc.id}" has no layers`,
          hint: 'Add at least one layer directive (e.g. TEXT, SHAPE, MOCKUP, CODE_BLOCK, GAUGE, RIG) inside the SCENE.',
        });
      }
      return {
        id: sc.id,
        duration: sc.duration,
        ...(sc.theme ? { theme: sc.theme } : {}),
        ...(sc.hideCaptionBar !== undefined ? { hideCaptionBar: sc.hideCaptionBar } : {}),
        ...(sc.background ? { background: sc.background } : {}),
        ...(sc.camera ? { camera: sc.camera } : {}),
        ...(sc.transitionIn ? { transitionIn: sc.transitionIn } : {}),
        ...(sc.header ? { header: sc.header } : {}),
        ...(sc.caption ? { caption: sc.caption } : {}),
        ...(sc.audioCues.length > 0 ? { audioCues: sc.audioCues } : {}),
        layers: sc.layers,
      };
    });

    const totalDuration = Number(
      compiledScenes.reduce((sum, sc) => sum + sc.duration, 0).toFixed(4),
    );
    doc = {
      schemaVersion: SCENE_SCHEMA_VERSION,
      id: docId,
      title,
      ...(description ? { description } : {}),
      width,
      height,
      fps,
      duration: totalDuration,
      seed,
      ...(docMasterVolume !== undefined ? { masterVolume: docMasterVolume } : {}),
      ...(docTheme ? { theme: docTheme } : {}),
      ...(docHideCaptionBar !== undefined ? { hideCaptionBar: docHideCaptionBar } : {}),
      ...(docCamera ? { camera: docCamera } : {}),
      audioCues: topAudioCues,
      ...(audioTracks.length > 0 ? { audioTracks } : {}),
      layers: topLayers,
      scenes: compiledScenes,
    };
  } else {
    if (topLayers.length === 0) {
      errors.push({
        line: 1,
        code: 'DSL_EMPTY_DOCUMENT',
        message: 'DSL script defines no scenes or layers',
        hint: 'Add a SCENE block or at least one layer directive (e.g. TEXT "Hello" x=0.5 y=0.5).',
      });
    }
    doc = {
      schemaVersion: SCENE_SCHEMA_VERSION,
      id: docId,
      title,
      ...(description ? { description } : {}),
      width,
      height,
      fps,
      duration: docDuration ?? 6,
      seed,
      ...(docMasterVolume !== undefined ? { masterVolume: docMasterVolume } : {}),
      ...(docTheme ? { theme: docTheme } : {}),
      ...(docHideCaptionBar !== undefined ? { hideCaptionBar: docHideCaptionBar } : {}),
      ...(docCamera ? { camera: docCamera } : {}),
      audioCues: topAudioCues,
      ...(audioTracks.length > 0 ? { audioTracks } : {}),
      layers: topLayers,
    };
  }

  const validation = validateSceneDocument(doc);
  if (!validation.ok) {
    return {
      ok: false,
      doc,
      errors,
      schemaErrors: validation.errors,
    };
  }

  if (errors.length > 0) {
    return {
      ok: false,
      doc: validation.value,
      errors,
      schemaErrors: [],
    };
  }

  return {
    ok: true,
    doc: validation.value,
    errors: [],
    schemaErrors: [],
  };
}

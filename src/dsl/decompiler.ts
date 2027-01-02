import type {
  AnimatableNumber,
  AudioCueSpec,
  AudioTrackSpec,
  CameraSpec,
  LayerSpec,
  LayerStyleProps,
  SceneDocument,
  SceneSegment,
} from '../core/schema';
import { getDocumentDuration } from '../core/evaluate';

function n(val: number): string {
  return Number(val.toFixed(4)).toString();
}

function q(val: string): string {
  return `"${val.replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\n/g, '\\n')}"`;
}

function formatAnim(anim: AnimatableNumber | undefined, scale = 1): string | undefined {
  if (anim === undefined) return undefined;
  if (typeof anim === 'number') return n(anim * scale);
  if (Array.isArray(anim)) {
    if (anim.length === 2) {
      const first = anim[0];
      const last = anim[1];
      const ease = first.easing ? `:${first.easing}` : '';
      return `${n(first.value * scale)}->${n(last.value * scale)}@${n(first.t)}..${n(last.t)}${ease}`;
    }
    if (anim.length > 2) {
      const parts = anim.map((kf) => {
        const ease = kf.easing ? `:${kf.easing}` : '';
        return `${n(kf.t)}:${n(kf.value * scale)}${ease}`;
      });
      return `keyframes(${parts.join(',')})`;
    }
    if (anim.length === 1) {
      return n(anim[0].value * scale);
    }
    return undefined;
  }
  if (anim.kind === 'wave') return n(anim.base * scale);
  if (anim.kind === 'spring') {
    return `spring(${n(anim.from * scale)}->${n(anim.to * scale)}@${n(anim.startTime)},${n(anim.spring.stiffness)},${n(anim.spring.damping)})`;
  }
  return undefined;
}

function animScalar(anim: AnimatableNumber | undefined, fallback: number): number {
  if (typeof anim === 'number') return anim;
  if (Array.isArray(anim)) {
    return anim.length > 0 ? anim[0].value : fallback;
  }
  if (anim) {
    if (anim.kind === 'wave') return anim.base;
    if (anim.kind === 'spring') return anim.to;
  }
  return fallback;
}

function commonStyleTokens(layer: LayerStyleProps): string[] {
  const out: string[] = [];
  if (layer.shadow) {
    out.push(
      `shadow=${q([n(layer.shadow.blur), n(layer.shadow.offsetX ?? 0), n(layer.shadow.offsetY ?? 0), layer.shadow.color ?? 'rgba(0,0,0,0.35)'].join(','))}`,
    );
  }
  if (layer.strokeDash && layer.strokeDash.length > 0) {
    out.push(`strokeDash=${q(layer.strokeDash.map(n).join(','))}`);
  }
  if (layer.fillGradient) {
    const angle = layer.fillGradient.angle !== undefined ? `${n(layer.fillGradient.angle)}:` : '';
    const stops = layer.fillGradient.stops.map((s) => s.color).join(',');
    out.push(`fillGradient=${q(`${layer.fillGradient.type}:${angle}${stops}`)}`);
  }
  return out;
}

function commonMetaTokens(layer: LayerSpec, sceneDuration: number): string[] {
  const out: string[] = [];
  if (layer.visible === false) out.push('visible=false');
  if (layer.startTime !== undefined && layer.startTime > 0) out.push(`start=${n(layer.startTime)}`);
  if (layer.endTime !== undefined && Math.abs(layer.endTime - sceneDuration) > 0.01) out.push(`end=${n(layer.endTime)}`);
  if (layer.zIndex !== undefined && layer.zIndex !== 0) out.push(`z=${n(layer.zIndex)}`);
  if (layer.role) out.push(`role=${layer.role}`);
  if (layer.allowOverlap) out.push('allowOverlap=true');
  if (layer.screenSpace) out.push('screenSpace=true');
  if (layer.layout?.grow !== undefined) out.push(`grow=${n(layer.layout.grow)}`);
  if (layer.layout?.basis !== undefined) out.push(`basis=${n(layer.layout.basis)}`);
  if (layer.layout?.minWidth !== undefined) out.push(`minWidth=${n(layer.layout.minWidth)}`);
  if (layer.layout?.minHeight !== undefined) out.push(`minHeight=${n(layer.layout.minHeight)}`);
  out.push(...commonStyleTokens(layer));
  return out;
}

function formatCamera(camera: CameraSpec, width: number, height: number, indent: string): string {
  const parts: string[] = [`${indent}CAMERA`];
  const camX = formatAnim(camera.x, 1 / width);
  if (camX) parts.push(`x=${camX}`);
  const camY = formatAnim(camera.y, 1 / height);
  if (camY) parts.push(`y=${camY}`);
  const zoom = formatAnim(camera.zoom);
  if (zoom) parts.push(`zoom=${zoom}`);
  const rot = formatAnim(camera.rotation, 180 / Math.PI);
  if (rot) parts.push(`rotation=${rot}`);
  const tilt = formatAnim(camera.tiltDeg);
  if (tilt) parts.push(`tiltDeg=${tilt}`);
  if (camera.shake) {
    const minDim = Math.min(width, height);
    parts.push(
      `shake=${q([n(camera.shake.startSec), n(camera.shake.durationSec), n(camera.shake.amp / minDim), n(camera.shake.freq ?? 16)].join(','))}`,
    );
  }
  return parts.join(' ');
}

function formatSfx(cue: AudioCueSpec, indent: string): string {
  const parts = [`${indent}SFX`, `t=${n(cue.t)}`, `kind=${cue.kind}`];
  if (cue.gain !== undefined) parts.push(`volume=${n(cue.gain)}`);
  if (cue.pitchHz !== undefined) parts.push(`pitch=${n(cue.pitchHz)}`);
  return parts.join(' ');
}

function formatAudioTrack(track: AudioTrackSpec, indent: string): string {
  const parts = [`${indent}AUDIO_TRACK`, `id=${q(track.id)}`, `asset=${q(track.assetId)}`];
  if (track.startSec !== undefined && track.startSec > 0) parts.push(`start=${n(track.startSec)}`);
  if (track.offsetSec !== undefined && track.offsetSec > 0) parts.push(`offset=${n(track.offsetSec)}`);
  if (track.durationSec !== undefined) parts.push(`duration=${n(track.durationSec)}`);
  if (track.volume !== undefined) parts.push(`volume=${n(track.volume)}`);
  if (track.fadeInSec !== undefined && track.fadeInSec > 0) parts.push(`fadeIn=${n(track.fadeInSec)}`);
  if (track.fadeOutSec !== undefined && track.fadeOutSec > 0) parts.push(`fadeOut=${n(track.fadeOutSec)}`);
  if (track.loop) parts.push('loop=true');
  return parts.join(' ');
}

function decompileLayer(
  layer: LayerSpec,
  width: number,
  height: number,
  sceneDuration: number,
  containerKind: 'none' | 'group' | 'stack',
  indent: string,
): string[] {
  const inContainer = containerKind !== 'none';
  const minDim = Math.min(width, height);
  const toNormX = (val: number) => (inContainer ? val : val / width);
  const toNormY = (val: number) => (inContainer ? val : val / height);
  const toNormSize = (val: number) => (inContainer ? val : val / minDim);

  const meta = commonMetaTokens(layer, sceneDuration);

  if (layer.type === 'group') {
    const gx = formatAnim(layer.x) ?? (containerKind === 'stack' ? '0' : '0.5');
    const gy = formatAnim(layer.y) ?? (containerKind === 'stack' ? '0' : '0.5');
    const parts = [`${indent}GROUP`, `id=${q(layer.id)}`, `x=${gx}`, `y=${gy}`];
    if (layer.width !== undefined) parts.push(`w=${n(layer.width)}`);
    if (layer.height !== undefined) parts.push(`h=${n(layer.height)}`);
    const sc = formatAnim(layer.scale);
    if (sc) parts.push(`scale=${sc}`);
    const rot = formatAnim(layer.rotation);
    if (rot) parts.push(`rotation=${rot}`);
    const op = formatAnim(layer.opacity);
    if (op) parts.push(`opacity=${op}`);
    if (layer.timeOffset !== undefined && layer.timeOffset > 0) parts.push(`timeOffset=${n(layer.timeOffset)}`);
    if (layer.clip === true) parts.push('clip=true');
    else if (typeof layer.clip === 'object' && layer.clip.radius !== undefined) parts.push(`clipRadius=${n(layer.clip.radius)}`);
    parts.push(...meta);

    const out = [parts.join(' ')];
    for (const child of layer.children) {
      out.push(...decompileLayer(child, width, height, sceneDuration, 'group', `${indent}  `));
    }
    out.push(`${indent}END_GROUP`);
    return out;
  }

  if (layer.type === 'stack') {
    const parts = [
      `${indent}STACK`,
      layer.direction,
      `id=${q(layer.id)}`,
      `x=${n(layer.x)}`,
      `y=${n(layer.y)}`,
      `w=${n(layer.width)}`,
      `h=${n(layer.height)}`,
    ];
    if (layer.gap !== undefined) parts.push(`gap=${n(layer.gap)}`);
    if (layer.padding !== undefined) {
      parts.push(
        Array.isArray(layer.padding)
          ? `padding=${q(layer.padding.map(n).join(','))}`
          : `padding=${n(layer.padding)}`,
      );
    }
    if (layer.align) parts.push(`align=${layer.align}`);
    if (layer.justify) parts.push(`justify=${layer.justify}`);
    if (layer.wrap) parts.push('wrap=true');
    if (layer.clip) parts.push('clip=true');
    parts.push(...meta);

    const out = [parts.join(' ')];
    for (const child of layer.children) {
      out.push(...decompileLayer(child, width, height, sceneDuration, 'stack', `${indent}  `));
    }
    out.push(`${indent}END_STACK`);
    return out;
  }

  const xScale = inContainer ? 1 : 1 / width;
  const yScale = inContainer ? 1 : 1 / height;
  const defaultCoord = containerKind === 'stack' ? '0' : '0.5';
  const tx = formatAnim(layer.transform?.x, xScale) ?? defaultCoord;
  const ty = formatAnim(layer.transform?.y, yScale) ?? defaultCoord;
  const opacity = formatAnim(layer.transform?.opacity);
  const scaleX = formatAnim(layer.transform?.scaleX);
  const rotDeg = formatAnim(layer.transform?.rotation, 180 / Math.PI);

  const posTokens = [`x=${tx}`, `y=${ty}`];
  if (scaleX && scaleX !== '1') posTokens.push(`scale=${scaleX}`);
  if (rotDeg && rotDeg !== '0') posTokens.push(`rotation=${rotDeg}`);
  if (opacity && opacity !== '1') posTokens.push(`opacity=${opacity}`);

  switch (layer.type) {
    case 'background': {
      const parts = [
        `${indent}BACKGROUND`,
        layer.style,
        `colors=${q(layer.colors.join(','))}`,
      ];
      if (layer.parallax !== undefined && layer.parallax > 0) parts.push(`parallax=${n(layer.parallax)}`);
      return [parts.join(' ')];
    }

    case 'text': {
      const maxW = Math.min(1, Math.max(0.05, toNormX(layer.maxWidth)));
      const parts = [
        `${indent}TEXT`,
        q(layer.text),
        ...posTokens,
        `w=${n(maxW)}`,
        `font=${q(layer.fontFamily)}`,
        `fontSize=${n(layer.fontSize / minDim)}`,
        `color=${q(layer.color)}`,
        ...(layer.align ? [`align=${layer.align}`] : []),
        ...(layer.backdropColor ? [`backdrop=${q(layer.backdropColor)}`] : []),
        ...meta,
      ];
      return [parts.join(' ')];
    }

    case 'shape': {
      if (layer.shape === 'wave' && layer.wave) {
        const wNorm = Math.min(1, Math.max(0.05, toNormX(layer.wave.length)));
        const ampNorm = Math.min(1, Math.max(0.01, toNormY(animScalar(layer.wave.amplitude, height * 0.05))));
        const hNorm = Math.min(1, Math.max(0.04, toNormY(animScalar(layer.height, height * 0.14))));
        const parts = [
          `${indent}WAVE`,
          layer.wave.mode ?? 'sine',
          ...posTokens,
          `w=${n(wNorm)}`,
          `h=${n(hNorm)}`,
          `amp=${n(ampNorm)}`,
          `cycles=${n(layer.wave.cycles)}`,
          `speed=${n(layer.wave.phaseSpeed)}`,
          ...(layer.wave.barCount !== undefined ? [`bars=${layer.wave.barCount}`] : []),
          ...(layer.wave.mirror !== undefined ? [`mirror=${String(layer.wave.mirror)}`] : []),
          ...(layer.wave.fillOpacity !== undefined ? [`fillOpacity=${n(layer.wave.fillOpacity)}`] : []),
          ...(layer.fill ? [`fill=${q(layer.fill)}`] : []),
          ...(layer.stroke ? [`stroke=${q(layer.stroke)}`] : []),
          ...meta,
        ];
        return [parts.join(' ')];
      }
      const wNorm = Math.min(1, Math.max(0.02, toNormX(animScalar(layer.width, width * 0.25))));
      const hNorm = Math.min(1, Math.max(0.02, toNormY(animScalar(layer.height, height * 0.15))));
      const rNorm = Math.min(1, Math.max(0.02, toNormSize(animScalar(layer.radius, minDim * 0.1))));
      const parts = [
        `${indent}SHAPE`,
        layer.shape,
        ...posTokens,
        `w=${n(wNorm)}`,
        `h=${n(hNorm)}`,
        `r=${n(rNorm)}`,
        ...(layer.fill ? [`fill=${q(layer.fill)}`] : []),
        ...(layer.stroke ? [`stroke=${q(layer.stroke)}`] : []),
        ...meta,
      ];
      return [parts.join(' ')];
    }

    case 'mockup': {
      const parts = [
        `${indent}MOCKUP`,
        layer.device ?? 'browser',
        ...posTokens,
        `w=${n(layer.width)}`,
        `h=${n(layer.height)}`,
        ...(layer.title ? [`title=${q(layer.title)}`] : []),
        ...(layer.url ? [`url=${q(layer.url)}`] : []),
        ...meta,
      ];
      return [parts.join(' ')];
    }

    case 'code_block': {
      const reveal = formatAnim(layer.revealProgress);
      const parts = [
        `${indent}CODE_BLOCK`,
        `lang=${layer.language ?? 'ts'}`,
        ...posTokens,
        `w=${n(layer.width)}`,
        `h=${n(layer.height)}`,
        ...(layer.lineNumbers !== undefined ? [`lineNumbers=${String(layer.lineNumbers)}`] : []),
        ...(layer.highlightLines?.length ? [`highlight=${q(layer.highlightLines.join(','))}`] : []),
        ...(reveal ? [`reveal=${reveal}`] : []),
        ...meta,
      ];
      return [
        parts.join(' '),
        `${indent}\`\`\`${layer.language ?? 'ts'}`,
        ...layer.code.split('\n'),
        `${indent}\`\`\``,
      ];
    }

    case 'speech_bubble': {
      const reveal = formatAnim(layer.revealProgress);
      const parts = [
        `${indent}SPEECH_BUBBLE`,
        q(layer.text),
        ...posTokens,
        `w=${n(layer.width)}`,
        `h=${n(layer.height)}`,
        `style=${layer.style ?? 'round'}`,
        `tail=${layer.tailDirection ?? 'bottom-left'}`,
        ...(layer.fill ? [`fill=${q(layer.fill)}`] : []),
        ...(layer.stroke ? [`stroke=${q(layer.stroke)}`] : []),
        ...(layer.textColor ? [`color=${q(layer.textColor)}`] : []),
        ...(reveal ? [`reveal=${reveal}`] : []),
        ...meta,
      ];
      return [parts.join(' ')];
    }

    case 'gauge': {
      const val = formatAnim(layer.value) ?? '50';
      const parts = [
        `${indent}GAUGE`,
        layer.variant ?? 'arc',
        ...posTokens,
        `w=${n(layer.width)}`,
        `h=${n(layer.height)}`,
        `value=${val}`,
        ...(layer.min !== undefined ? [`min=${n(layer.min)}`] : []),
        ...(layer.max !== undefined ? [`max=${n(layer.max)}`] : []),
        ...(layer.label ? [`label=${q(layer.label)}`] : []),
        ...(layer.unit ? [`unit=${q(layer.unit)}`] : []),
        ...(layer.thresholds?.length
          ? [`thresholds=${q(layer.thresholds.map((t) => `${n(t.at)}:${t.color}`).join(','))}`]
          : []),
        ...meta,
      ];
      return [parts.join(' ')];
    }

    case 'counter': {
      const parts = [
        `${indent}COUNTER`,
        ...(layer.label ? [q(layer.label)] : []),
        ...posTokens,
        `from=${n(layer.from)}`,
        `to=${n(layer.to)}`,
        `startSec=${n(layer.startSec)}`,
        `duration=${n(layer.durationSec)}`,
        `decimals=${layer.decimals}`,
        `fontSize=${n(layer.fontSize / minDim)}`,
        `color=${q(layer.color)}`,
        ...(layer.prefix ? [`prefix=${q(layer.prefix)}`] : []),
        ...(layer.suffix ? [`suffix=${q(layer.suffix)}`] : []),
        ...(layer.ease ? [`ease=${layer.ease}`] : []),
        ...meta,
      ];
      return [parts.join(' ')];
    }

    case 'callout': {
      const parts = [
        `${indent}CALLOUT`,
        q(layer.text),
        `targetX=${n(toNormX(layer.targetX))}`,
        `targetY=${n(toNormY(layer.targetY))}`,
        `labelX=${n(toNormX(layer.labelX))}`,
        `labelY=${n(toNormY(layer.labelY))}`,
        `color=${q(layer.color)}`,
        ...(layer.elbowStyle ? [`elbow=${layer.elbowStyle}`] : []),
        ...meta,
      ];
      return [parts.join(' ')];
    }

    case 'fx': {
      const parts = [
        `${indent}FX`,
        layer.variant,
        `x=${n(toNormX(layer.x))}`,
        `y=${n(toNormY(layer.y))}`,
        `r=${n(Math.min(1, Math.max(0.02, toNormSize(layer.radius))))}`,
        `color=${q(layer.color)}`,
        `startSec=${n(layer.startSec)}`,
        `duration=${n(layer.durationSec)}`,
        ...(layer.count !== undefined ? [`count=${layer.count}`] : []),
        ...meta,
      ];
      return [parts.join(' ')];
    }

    case 'plane25d': {
      const parts = [
        `${indent}PLANE25D`,
        ...(layer.title ? [q(layer.title)] : []),
        ...posTokens,
        `w=${n(Math.min(1, Math.max(0.05, toNormX(layer.width))))}`,
        `h=${n(Math.min(1, Math.max(0.05, toNormY(layer.height))))}`,
        `tiltX=${formatAnim(layer.tiltX) ?? '0.25'}`,
        `tiltY=${formatAnim(layer.tiltY) ?? '-0.2'}`,
        `fill=${q(layer.fill)}`,
        `stroke=${q(layer.stroke)}`,
        ...(layer.accentColor ? [`accent=${q(layer.accentColor)}`] : []),
        ...(layer.subtitle ? [`subtitle=${q(layer.subtitle)}`] : []),
        ...(layer.metricValue ? [`metric=${q(layer.metricValue)}`] : []),
        ...(layer.metricUnit ? [`unit=${q(layer.metricUnit)}`] : []),
        ...meta,
      ];
      return [parts.join(' ')];
    }

    case 'solid25d': {
      const sizeNorm = Math.min(1, Math.max(0.04, toNormSize(animScalar(layer.size, minDim * 0.16))));
      const parts = [
        `${indent}SOLID25D`,
        layer.solid,
        ...posTokens,
        `size=${n(sizeNorm)}`,
        `rotX=${formatAnim(layer.rotX) ?? '0.4'}`,
        `rotY=${formatAnim(layer.rotY) ?? '0.6'}`,
        `color=${q(layer.baseColor)}`,
        ...(layer.edgeColor ? [`edgeColor=${q(layer.edgeColor)}`] : []),
        ...meta,
      ];
      return [parts.join(' ')];
    }

    case 'rig': {
      const parts = [
        `${indent}RIG`,
        'wave',
        ...posTokens,
        `scale=${formatAnim(layer.scale) ?? '1'}`,
        `color=${q(layer.strokeColor)}`,
        `accent=${q(layer.accentColor)}`,
        ...(layer.props?.[0] ? [`prop=${q(`${layer.props[0].anchor}:${layer.props[0].kind}:${layer.props[0].color}`)}`] : []),
        ...meta,
      ];
      return [parts.join(' ')];
    }

    case 'splitCompare': {
      const barsEncoded = layer.bars
        .map((b) => `${b.label}:${n(b.leftValue)}:${n(b.rightValue)}:${n(b.maxValue)}:${b.unit}`)
        .join(';');
      const parts = [
        `${indent}SPLIT_COMPARE`,
        ...posTokens,
        `w=${n(Math.min(1, Math.max(0.05, toNormX(layer.width))))}`,
        `h=${n(Math.min(1, Math.max(0.05, toNormY(layer.height))))}`,
        `splitRatio=${formatAnim(layer.splitRatio) ?? '0.5'}`,
        `reveal=${formatAnim(layer.revealProgress) ?? '1'}`,
        `leftTitle=${q(layer.leftTitle)}`,
        `leftBadge=${q(layer.leftBadge)}`,
        `leftColor=${q(layer.leftColor)}`,
        `leftBg=${q(layer.leftBg)}`,
        `rightTitle=${q(layer.rightTitle)}`,
        `rightBadge=${q(layer.rightBadge)}`,
        `rightColor=${q(layer.rightColor)}`,
        `rightBg=${q(layer.rightBg)}`,
        `bars=${q(barsEncoded)}`,
        ...meta,
      ];
      return [parts.join(' ')];
    }

    case 'image': {
      const parts = [
        `${indent}IMAGE`,
        `asset=${q(layer.assetId)}`,
        ...posTokens,
        `w=${n(layer.width)}`,
        `h=${n(layer.height)}`,
        `fit=${layer.fit ?? 'contain'}`,
        ...(layer.cornerRadius !== undefined && layer.cornerRadius > 0 ? [`radius=${n(layer.cornerRadius)}`] : []),
        ...meta,
      ];
      return [parts.join(' ')];
    }
  }
}

function decompileSceneSegment(scene: SceneSegment, width: number, height: number): string[] {
  const headerParts = [`SCENE`, q(scene.id), `duration=${n(scene.duration)}`];
  if (scene.theme) headerParts.push(`theme=${scene.theme}`);
  if (scene.background) {
    if (typeof scene.background === 'string') {
      headerParts.push(`backdrop=${q(scene.background)}`);
    } else {
      headerParts.push(`backdrop=${scene.background.style}`);
      if (scene.background.colors.length > 0) {
        headerParts.push(`colors=${q(scene.background.colors.join(','))}`);
      }
      if (scene.background.parallax) {
        headerParts.push(`parallax=${n(scene.background.parallax)}`);
      }
    }
  }
  if (scene.transitionIn) {
    headerParts.push(`transition=${scene.transitionIn.type}`);
    headerParts.push(`transitionDuration=${n(scene.transitionIn.durationSec)}`);
  }
  if (scene.hideCaptionBar !== undefined) {
    headerParts.push(`hideCaptionBar=${String(scene.hideCaptionBar)}`);
  }
  if (scene.header) headerParts.push(`header=${q(scene.header.text)}`);
  if (scene.caption) headerParts.push(`caption=${q(scene.caption.text)}`);

  const out: string[] = [headerParts.join(' ')];
  if (scene.camera) out.push(formatCamera(scene.camera, width, height, '  '));
  for (const cue of scene.audioCues ?? []) out.push(formatSfx(cue, '  '));
  for (const layer of scene.layers) {
    out.push(...decompileLayer(layer, width, height, scene.duration, 'none', '  '));
  }
  return out;
}

/**
 * Converts any valid SceneDocument IR v1 (single-scene or multi-scene) back
 * into readable, round-trippable 2D Forge DSL.
 */
export function decompileToDsl(doc: SceneDocument): string {
  const totalDuration = getDocumentDuration(doc);
  const videoParts = [
    'VIDEO',
    `${doc.width}x${doc.height}`,
    q(doc.title),
    `fps=${n(doc.fps)}`,
    `seed=${doc.seed}`,
  ];
  if (!doc.scenes?.length) videoParts.push(`duration=${n(totalDuration)}`);
  if (doc.theme) videoParts.push(`theme=${doc.theme}`);
  if (doc.hideCaptionBar !== undefined) videoParts.push(`hideCaptionBar=${String(doc.hideCaptionBar)}`);
  if (doc.masterVolume !== undefined) videoParts.push(`masterVolume=${n(doc.masterVolume)}`);

  const lines: string[] = [videoParts.join(' ')];

  for (const track of doc.audioTracks ?? []) {
    lines.push(formatAudioTrack(track, ''));
  }

  if (doc.camera && !doc.scenes?.length) {
    lines.push(formatCamera(doc.camera, doc.width, doc.height, ''));
  }

  if (doc.scenes && doc.scenes.length > 0) {
    for (const scene of doc.scenes) {
      lines.push('');
      lines.push(...decompileSceneSegment(scene, doc.width, doc.height));
    }
  } else {
    for (const cue of doc.audioCues ?? []) {
      lines.push(formatSfx(cue, ''));
    }
    for (const layer of doc.layers ?? []) {
      lines.push(...decompileLayer(layer, doc.width, doc.height, totalDuration, 'none', ''));
    }
  }

  return lines.join('\n');
}

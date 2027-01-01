/**
 * Pure Canvas 2D renderer: drawEvaluatedFrame(ctx, frame, assets, profile).
 * Runs identically on HTMLCanvasElement (main thread) and OffscreenCanvas (Web Worker).
 * Zero React or DOM-only imports. Zero WebGL / 3D libraries.
 */

import type {
  EvaluatedBackgroundLayer,
  EvaluatedCalloutLayer,
  EvaluatedContainerLayer,
  EvaluatedCounterLayer,
  EvaluatedFxLayer,
  EvaluatedFrame,
  EvaluatedLayer,
  EvaluatedPlane25DLayer,
  EvaluatedRigLayer,
  EvaluatedShapeLayer,
  EvaluatedSolid25DLayer,
  EvaluatedSplitCompareLayer,
  EvaluatedTextLayer,
} from './evaluate';
import { resolveCanvasFontString } from './fonts';
import type { RenderProfile } from './governor';
import { applyEasing, clamp, hash01, lerp } from './math';
import { projectConvexSolid, projectTiltedPlane, shadeHexColor } from './projector25d';
import { solveStickRig } from './rig';
import { layoutMultilineText } from './textLayout';

export type AnyCanvas2DContext =
  | CanvasRenderingContext2D
  | OffscreenCanvasRenderingContext2D;

export interface RenderAssets {
  images?: ReadonlyMap<string, ImageBitmap>;
}

function drawRoundedRectPath(
  ctx: AnyCanvas2DContext,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
): void {
  const radius = Math.max(0, Math.min(r, w * 0.5, h * 0.5));
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + w - radius, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
  ctx.lineTo(x + w, y + h - radius);
  ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
  ctx.lineTo(x + radius, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.closePath();
}

function drawBackgroundLayer(
  ctx: AnyCanvas2DContext,
  layer: EvaluatedBackgroundLayer,
  width: number,
  height: number,
  profile: RenderProfile,
): void {
  ctx.save();
  ctx.globalAlpha = layer.transform.opacity;

  if (layer.style === 'solid' || layer.colors.length === 1) {
    ctx.fillStyle = layer.colors[0] ?? '#09090B';
    ctx.fillRect(0, 0, width, height);
  } else if (layer.style === 'linearGradient') {
    const rad = ((layer.angleDeg - 90) * Math.PI) / 180;
    const cx = width * 0.5;
    const cy = height * 0.5;
    const len = Math.hypot(width, height) * 0.5;
    const grad = ctx.createLinearGradient(
      cx - Math.cos(rad) * len,
      cy - Math.sin(rad) * len,
      cx + Math.cos(rad) * len,
      cy + Math.sin(rad) * len,
    );
    layer.colors.forEach((col, i) => {
      grad.addColorStop(i / Math.max(1, layer.colors.length - 1), col);
    });
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, width, height);
  } else {
    const cx = width * 0.5;
    const cy = height * 0.38;
    const grad = ctx.createRadialGradient(
      cx,
      cy,
      0,
      cx,
      cy,
      Math.max(width, height) * 0.72,
    );
    layer.colors.forEach((col, i) => {
      grad.addColorStop(i / Math.max(1, layer.colors.length - 1), col);
    });
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, width, height);
  }

  if (layer.grid?.enabled && (profile.enableDetailGrid || layer.grid.spacing >= 72)) {
    const spacing = Math.max(24, layer.grid.spacing);
    const offsetY = ((layer.grid.scrollOffsetY % spacing) + spacing) % spacing;

    ctx.strokeStyle = layer.grid.color;
    ctx.lineWidth = layer.grid.lineWidth;
    ctx.beginPath();
    for (let x = spacing * 0.5; x < width; x += spacing) {
      ctx.moveTo(x, 0);
      ctx.lineTo(x, height);
    }
    for (let y = offsetY; y < height; y += spacing) {
      ctx.moveTo(0, y);
      ctx.lineTo(width, y);
    }
    ctx.stroke();

    if (layer.grid.dotRadius > 0 && profile.enableDetailGrid) {
      ctx.fillStyle = layer.grid.color;
      for (let x = spacing * 0.5; x < width; x += spacing) {
        for (let y = offsetY; y < height; y += spacing) {
          ctx.beginPath();
          ctx.arc(x, y, layer.grid.dotRadius, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }
  }

  ctx.restore();
}

function drawShapeLayer(
  ctx: AnyCanvas2DContext,
  layer: EvaluatedShapeLayer,
  profile: RenderProfile,
): void {
  ctx.save();
  ctx.globalAlpha = layer.transform.opacity;
  ctx.translate(layer.transform.x, layer.transform.y);
  ctx.rotate(layer.transform.rotation);
  ctx.scale(layer.transform.scaleX, layer.transform.scaleY);

  if (layer.dash && layer.dash.length > 0) {
    ctx.setLineDash(layer.dash);
    ctx.lineDashOffset = -layer.dashOffset;
  }

  const pathPoints = (): Array<{ x: number; y: number }> => {
    if (layer.shape === 'line' || layer.shape === 'arrow') {
      return [{ x: 0, y: 0 }, { x: layer.x2, y: layer.y2 }];
    }
    if (layer.shape === 'arc') {
      const points: Array<{ x: number; y: number }> = [];
      const samples = Math.max(12, Math.ceil(Math.abs(layer.endAngle - layer.startAngle) * 24));
      for (let i = 0; i <= samples; i++) {
        const angle = layer.startAngle + (layer.endAngle - layer.startAngle) * (i / samples);
        points.push({ x: Math.cos(angle) * layer.radius, y: Math.sin(angle) * layer.radius });
      }
      return points;
    }
    if (layer.shape === 'path' && layer.path) {
      const { viewBox, points } = layer.path;
      return points.map((point) => ({
        x: ((point.x - viewBox.x) / viewBox.width - 0.5) * layer.width,
        y: ((point.y - viewBox.y) / viewBox.height - 0.5) * layer.height,
      }));
    }
    return [];
  };
  const vectorPoints = pathPoints();
  const vectorLength = vectorPoints.reduce((total, point, index) => {
    if (index === 0) return total;
    return total + Math.hypot(point.x - vectorPoints[index - 1].x, point.y - vectorPoints[index - 1].y);
  }, 0);
  const strokeVector = (progress: number) => {
    if (vectorPoints.length < 2 || vectorLength <= 0 || progress <= 0) return;
    ctx.beginPath();
    ctx.moveTo(vectorPoints[0].x, vectorPoints[0].y);
    for (let i = 1; i < vectorPoints.length; i++) ctx.lineTo(vectorPoints[i].x, vectorPoints[i].y);
    if (progress < 0.999) {
      ctx.setLineDash([vectorLength * progress, Math.max(0.01, vectorLength)]);
      ctx.lineDashOffset = 0;
    }
    ctx.strokeStyle = layer.stroke ?? '#F4F4F5';
    ctx.lineWidth = layer.lineWidth;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.stroke();
    ctx.setLineDash(progress >= 0.999 ? layer.dash ?? [] : []);
    ctx.lineDashOffset = progress >= 0.999 ? -layer.dashOffset : 0;
  };
  const drawPulses = () => {
    const pulses = layer.signalPulses;
    if (!pulses || vectorPoints.length < 2 || vectorLength <= 0) return;
    const segments: number[] = [];
    for (let i = 1; i < vectorPoints.length; i++) {
      segments.push(Math.hypot(vectorPoints[i].x - vectorPoints[i - 1].x, vectorPoints[i].y - vectorPoints[i - 1].y));
    }
    const count = Math.min(32, Math.max(0, Math.round(pulses.count)));
    ctx.save();
    ctx.fillStyle = pulses.color;
    ctx.shadowColor = pulses.color;
    ctx.shadowBlur = Math.max(5, (pulses.radius ?? 5) * 2);
    for (let i = 0; i < count; i++) {
      const normalized = ((layer.time * pulses.speed + i / count) % 1 + 1) % 1;
      if (normalized > layer.drawProgress) continue;
      let remaining = normalized * vectorLength;
      let segment = 0;
      while (segment < segments.length - 1 && remaining > segments[segment]) {
        remaining -= segments[segment];
        segment++;
      }
      const a = vectorPoints[segment];
      const b = vectorPoints[segment + 1];
      const u = segments[segment] > 0 ? remaining / segments[segment] : 0;
      ctx.beginPath();
      ctx.arc(lerp(a.x, b.x, u), lerp(a.y, b.y, u), pulses.radius ?? 5, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  };

  switch (layer.shape) {
    case 'rect': {
      drawRoundedRectPath(
        ctx,
        -layer.width * 0.5,
        -layer.height * 0.5,
        layer.width,
        layer.height,
        layer.cornerRadius,
      );
      if (layer.fill) {
        ctx.fillStyle = layer.fill;
        ctx.fill();
      }
      if (layer.stroke) {
        ctx.strokeStyle = layer.stroke;
        ctx.lineWidth = layer.lineWidth;
        ctx.stroke();
      }
      break;
    }
    case 'circle':
    case 'ring': {
      ctx.beginPath();
      ctx.arc(0, 0, Math.max(1, layer.radius), 0, Math.PI * 2);
      if (layer.shape === 'circle' && layer.fill) {
        ctx.fillStyle = layer.fill;
        ctx.fill();
      }
      if (layer.stroke) {
        ctx.strokeStyle = layer.stroke;
        ctx.lineWidth = layer.lineWidth;
        ctx.stroke();
      }
      break;
    }
    case 'polygon': {
      const sides = Math.max(3, Math.round(layer.sides));
      const r = Math.max(1, layer.radius);
      ctx.beginPath();
      for (let i = 0; i < sides; i++) {
        const a = (i / sides) * Math.PI * 2 - Math.PI * 0.5;
        const px = Math.cos(a) * r;
        const py = Math.sin(a) * r;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      if (layer.fill) {
        ctx.fillStyle = layer.fill;
        ctx.fill();
      }
      if (layer.stroke) {
        ctx.strokeStyle = layer.stroke;
        ctx.lineWidth = layer.lineWidth;
        ctx.stroke();
      }
      break;
    }
    case 'line': {
      strokeVector(layer.drawProgress);
      drawPulses();
      break;
    }
    case 'arrow': {
      strokeVector(layer.drawProgress);
      if (layer.drawProgress >= 0.999 && vectorPoints.length >= 2) {
        const end = vectorPoints[vectorPoints.length - 1];
        const prev = vectorPoints[vectorPoints.length - 2];
        const angle = Math.atan2(end.y - prev.y, end.x - prev.x);
        const head = Math.max(12, layer.lineWidth * 3);
        ctx.beginPath();
        ctx.moveTo(end.x, end.y);
        ctx.lineTo(end.x - Math.cos(angle - 0.48) * head, end.y - Math.sin(angle - 0.48) * head);
        ctx.moveTo(end.x, end.y);
        ctx.lineTo(end.x - Math.cos(angle + 0.48) * head, end.y - Math.sin(angle + 0.48) * head);
        ctx.strokeStyle = layer.stroke ?? '#F4F4F5';
        ctx.lineWidth = layer.lineWidth;
        ctx.stroke();
      }
      drawPulses();
      break;
    }
    case 'arc': {
      ctx.beginPath();
      ctx.arc(0, 0, Math.max(1, layer.radius), layer.startAngle, layer.startAngle + (layer.endAngle - layer.startAngle) * layer.drawProgress);
      ctx.strokeStyle = layer.stroke ?? '#F4F4F5';
      ctx.lineWidth = layer.lineWidth;
      ctx.lineCap = 'round';
      ctx.stroke();
      drawPulses();
      break;
    }
    case 'path': {
      strokeVector(layer.drawProgress);
      drawPulses();
      break;
    }
    case 'wave': {
      const w = layer.wave;
      if (!w) break;
      const count = Math.max(18, Math.round(w.samples * profile.waveDetailScale));
      const halfLen = w.length * 0.5;
      ctx.beginPath();
      for (let i = 0; i <= count; i++) {
        const u = i / count;
        const x = -halfLen + u * w.length;
        const env = Math.sin(u * Math.PI); // Smooth tapered ends
        let y = Math.sin(u * Math.PI * 2 * w.cycles + w.phase) * w.amplitude * env;
        if (w.harmonics > 1) {
          y += Math.sin(u * Math.PI * 4 * w.cycles - w.phase * 1.4) * (w.amplitude * 0.34) * env;
        }
        if (w.harmonics > 2) {
          y += Math.cos(u * Math.PI * 6 * w.cycles + w.phase * 2.1) * (w.amplitude * 0.16) * env;
        }
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.strokeStyle = layer.stroke ?? '#38BDF8';
      ctx.lineWidth = layer.lineWidth;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.stroke();
      break;
    }
    case 'orbit': {
      const o = layer.orbit;
      if (!o) break;
      ctx.beginPath();
      ctx.ellipse(0, 0, o.rx, o.ry, 0, 0, Math.PI * 2);
      if (layer.stroke) {
        ctx.strokeStyle = layer.stroke;
        ctx.lineWidth = layer.lineWidth;
        ctx.stroke();
      }
      ctx.fillStyle = o.dotColor;
      for (let i = 0; i < o.dotCount; i++) {
        const a = o.angleOffset + (i / o.dotCount) * Math.PI * 2;
        const dx = Math.cos(a) * o.rx;
        const dy = Math.sin(a) * o.ry;
        ctx.beginPath();
        ctx.arc(dx, dy, o.dotRadius, 0, Math.PI * 2);
        ctx.fill();
      }
      break;
    }
  }

  ctx.restore();
}

function drawTextLayer(
  ctx: AnyCanvas2DContext,
  layer: EvaluatedTextLayer,
  frameTime: number,
): void {
  ctx.save();
  ctx.globalAlpha = layer.transform.opacity;
  ctx.translate(layer.transform.x, layer.transform.y);
  ctx.rotate(layer.transform.rotation);
  ctx.scale(layer.transform.scaleX, layer.transform.scaleY);

  const fontString = resolveCanvasFontString(
    layer.fontFamily,
    layer.fontSize,
    layer.fontWeight,
  );
  ctx.font = fontString;
  ctx.textBaseline = 'alphabetic';

  const layout = layoutMultilineText(
    {
      text: layer.text,
      maxWidth: layer.maxWidth,
      fontSize: layer.fontSize,
      lineHeightMultiplier: layer.lineHeight,
      align: layer.align,
      direction: layer.direction,
      revealAtLine: (lineIdx) => {
        const start = layer.revealStart + lineIdx * layer.lineStagger;
        if (layer.revealDuration <= 0) return 1;
        const raw = clamp((frameTime - start) / layer.revealDuration, 0, 1);
        return applyEasing('easeOutQuart', raw);
      },
    },
    {
      measureWidth: (txt: string) => ctx.measureText(txt).width,
    },
  );

  // Center the text box horizontally around transform.x when align is center, else anchor left at 0
  const offsetX = layer.align === 'center' ? -layer.maxWidth * 0.5 : 0;

  if (layer.backdropColor && layout.lines.length > 0) {
    const pad = layer.backdropPadding;
    const boxW = layout.totalWidth + pad * 2;
    const boxH = layout.totalHeight + pad * 1.4;
    const bx =
      layer.align === 'center'
        ? -boxW * 0.5
        : layer.align === 'right'
          ? layer.maxWidth - boxW
          : -pad;
    drawRoundedRectPath(ctx, bx, -pad * 0.7, boxW, boxH, layer.backdropRadius);
    ctx.fillStyle = layer.backdropColor;
    ctx.fill();
  }

  ctx.fillStyle = layer.color;

  for (const line of layout.lines) {
    if (line.revealProgress <= 0.002) continue;
    ctx.save();
    ctx.beginPath();
    ctx.rect(
      offsetX + line.clipRect.x,
      line.clipRect.y,
      line.clipRect.width,
      line.clipRect.height,
    );
    ctx.clip();

    // Subtle upward kinetic settle per line
    const slideY = (1 - line.revealProgress) * (layer.fontSize * 0.24);
    if ('direction' in ctx) {
      (ctx as CanvasRenderingContext2D).direction = line.direction;
    }
    ctx.textAlign = 'left';
    ctx.fillText(line.text, offsetX + line.x, line.baselineY + slideY);
    ctx.restore();
  }

  ctx.restore();
}

function drawPlane25DLayer(
  ctx: AnyCanvas2DContext,
  layer: EvaluatedPlane25DLayer,
  profile: RenderProfile,
): void {
  const divisions = Math.min(layer.gridDivisions, profile.planeSubdivisions);
  const projected = projectTiltedPlane({
    width: layer.width,
    height: layer.height,
    tiltX: layer.tiltX,
    tiltY: layer.tiltY,
    yawZ: layer.yawZ,
    focalLength: layer.focalLength,
    divisions,
  });

  ctx.save();
  ctx.globalAlpha = layer.transform.opacity;
  ctx.translate(layer.transform.x, layer.transform.y);
  ctx.scale(layer.transform.scaleX, layer.transform.scaleY);

  const [c0, c1, c2, c3] = projected.corners;

  // Soft depth shadow beneath plane on balanced/high tiers
  if (profile.enableShadows) {
    ctx.save();
    ctx.translate(0, 26);
    ctx.beginPath();
    ctx.moveTo(c0.x, c0.y);
    ctx.lineTo(c1.x, c1.y);
    ctx.lineTo(c2.x, c2.y);
    ctx.lineTo(c3.x, c3.y);
    ctx.closePath();
    ctx.fillStyle = 'rgba(0, 0, 0, 0.34)';
    ctx.fill();
    ctx.restore();
  }

  // Main surface quad
  ctx.beginPath();
  ctx.moveTo(c0.x, c0.y);
  ctx.lineTo(c1.x, c1.y);
  ctx.lineTo(c2.x, c2.y);
  ctx.lineTo(c3.x, c3.y);
  ctx.closePath();
  ctx.fillStyle = layer.fill;
  ctx.fill();

  // Perspective grid lines
  if (layer.gridColor) {
    ctx.strokeStyle = layer.gridColor;
    ctx.lineWidth = 1.25;
    ctx.beginPath();
    for (const [a, b] of projected.gridLines) {
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
    }
    ctx.stroke();
  }

  // Projected waveform embedded directly onto the tilted 2.5D plane
  const waveSamples = Math.max(20, Math.round(48 * profile.waveDetailScale));
  ctx.beginPath();
  for (let i = 0; i <= waveSamples; i++) {
    const u = -0.42 + (i / waveSamples) * 0.84;
    const norm = i / waveSamples;
    const env = Math.sin(norm * Math.PI);
    const v = 0.14 + Math.sin(norm * Math.PI * 4 + layer.waveformPhase) * 0.16 * env;
    const pt = projected.projectLocal(u, v);
    if (i === 0) ctx.moveTo(pt.x, pt.y);
    else ctx.lineTo(pt.x, pt.y);
  }
  ctx.strokeStyle = layer.accentColor;
  ctx.lineWidth = 3.5;
  ctx.lineCap = 'round';
  ctx.stroke();

  // Projected HUD header accent bar & corner ticks
  const barA = projected.projectLocal(-0.42, -0.34);
  const barB = projected.projectLocal(0.42, -0.34);
  ctx.beginPath();
  ctx.moveTo(barA.x, barA.y);
  ctx.lineTo(barB.x, barB.y);
  ctx.strokeStyle = layer.stroke;
  ctx.lineWidth = 1.5;
  ctx.stroke();

  // Projected title & metric readout anchored to plane UV coordinates
  if (layer.title) {
    const pTitle = projected.projectLocal(-0.42, -0.4);
    ctx.font = resolveCanvasFontString('Space Grotesk', 24 * pTitle.scale, 700);
    ctx.fillStyle = '#F4F4F5';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(layer.title, pTitle.x, pTitle.y);
  }

  if (layer.subtitle) {
    const pSub = projected.projectLocal(-0.42, -0.24);
    ctx.font = resolveCanvasFontString('Inter', 17 * pSub.scale, 400);
    ctx.fillStyle = 'rgba(228, 228, 231, 0.72)';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(layer.subtitle, pSub.x, pSub.y);
  }

  if (layer.metricValue) {
    const pVal = projected.projectLocal(0.42, -0.39);
    ctx.font = resolveCanvasFontString('Space Grotesk', 26 * pVal.scale, 700);
    ctx.fillStyle = layer.accentColor;
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';
    ctx.fillText(
      `${layer.metricValue}${layer.metricUnit ? ` ${layer.metricUnit}` : ''}`,
      pVal.x,
      pVal.y,
    );
  }

  // Crisp outer perimeter border
  ctx.beginPath();
  ctx.moveTo(c0.x, c0.y);
  ctx.lineTo(c1.x, c1.y);
  ctx.lineTo(c2.x, c2.y);
  ctx.lineTo(c3.x, c3.y);
  ctx.closePath();
  ctx.strokeStyle = layer.stroke;
  ctx.lineWidth = 2.5;
  ctx.stroke();

  ctx.restore();
}

function drawSolid25DLayer(
  ctx: AnyCanvas2DContext,
  layer: EvaluatedSolid25DLayer,
  profile: RenderProfile,
): void {
  const projected = projectConvexSolid({
    solid: layer.solid,
    size: layer.size,
    heightRatio: layer.heightRatio,
    rotX: layer.rotX,
    rotY: layer.rotY,
    rotZ: layer.rotZ,
    focalLength: layer.focalLength,
    lightDir: layer.lightDir,
  });

  ctx.save();
  ctx.globalAlpha = layer.transform.opacity;
  ctx.translate(layer.transform.x, layer.transform.y);
  ctx.scale(layer.transform.scaleX, layer.transform.scaleY);

  if (profile.enableShadows) {
    ctx.save();
    ctx.beginPath();
    ctx.ellipse(0, layer.size * 0.72, layer.size * 0.44, layer.size * 0.12, 0, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(0, 0, 0, 0.34)';
    ctx.fill();
    ctx.restore();
  }

  for (const face of projected.faces) {
    if (face.points.length < 3) continue;
    ctx.beginPath();
    ctx.moveTo(face.points[0].x, face.points[0].y);
    for (let i = 1; i < face.points.length; i++) {
      ctx.lineTo(face.points[i].x, face.points[i].y);
    }
    ctx.closePath();
    ctx.fillStyle = shadeHexColor(layer.baseColor, face.shade);
    ctx.fill();
    ctx.strokeStyle = layer.edgeColor;
    ctx.lineWidth = 2;
    ctx.lineJoin = 'round';
    ctx.stroke();
  }

  ctx.restore();
}

function drawRigLayer(
  ctx: AnyCanvas2DContext,
  layer: EvaluatedRigLayer,
  profile: RenderProfile,
): void {
  const solved = solveStickRig(layer.pose, layer.scale);

  ctx.save();
  ctx.globalAlpha = layer.transform.opacity;
  ctx.translate(layer.transform.x, layer.transform.y);
  ctx.rotate(layer.transform.rotation);
  ctx.scale(layer.transform.scaleX, layer.transform.scaleY);

  // Subtle ground shadow
  if (profile.enableShadows) {
    ctx.beginPath();
    ctx.ellipse(0, 8 * layer.scale, 58 * layer.scale, 11 * layer.scale, 0, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(0, 0, 0, 0.35)';
    ctx.fill();
  }

  const drawLimb = (
    a: { x: number; y: number },
    b: { x: number; y: number },
    color: string,
    width: number,
  ) => {
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.lineCap = 'round';
    ctx.stroke();
  };

  const lw = layer.lineWidth * layer.scale;

  // Back arm & legs
  drawLimb(solved.hip, solved.kneeL, layer.strokeColor, lw);
  drawLimb(solved.kneeL, solved.footL, layer.strokeColor, lw * 0.92);
  drawLimb(solved.hip, solved.kneeR, layer.strokeColor, lw);
  drawLimb(solved.kneeR, solved.footR, layer.strokeColor, lw * 0.92);

  // Torso
  drawLimb(solved.hip, solved.neck, layer.strokeColor, lw * 1.18);

  // Arms
  drawLimb(solved.shoulderL, solved.elbowL, layer.strokeColor, lw * 0.92);
  drawLimb(solved.elbowL, solved.handL, layer.strokeColor, lw * 0.85);
  drawLimb(solved.shoulderR, solved.elbowR, layer.strokeColor, lw * 0.92);
  drawLimb(solved.elbowR, solved.handR, layer.strokeColor, lw * 0.85);

  // Joint accent dots
  ctx.fillStyle = layer.accentColor;
  for (const joint of [solved.hip, solved.neck, solved.elbowL, solved.elbowR]) {
    ctx.beginPath();
    ctx.arc(joint.x, joint.y, lw * 0.36, 0, Math.PI * 2);
    ctx.fill();
  }

  // Head
  ctx.beginPath();
  ctx.arc(solved.headCenter.x, solved.headCenter.y, solved.headRadius, 0, Math.PI * 2);
  ctx.fillStyle = '#18181B';
  ctx.fill();
  ctx.strokeStyle = layer.strokeColor;
  ctx.lineWidth = lw * 0.72;
  ctx.stroke();

  // Visor accent on head facing right/forward
  ctx.save();
  ctx.translate(solved.headCenter.x, solved.headCenter.y);
  ctx.rotate(solved.headAngle);
  ctx.fillStyle = layer.accentColor;
  drawRoundedRectPath(
    ctx,
    -solved.headRadius * 0.25,
    -solved.headRadius * 0.22,
    solved.headRadius * 0.82,
    solved.headRadius * 0.36,
    solved.headRadius * 0.16,
  );
  ctx.fill();
  ctx.restore();

  // Attached props locked onto named rig anchors
  for (const prop of layer.props) {
    const anchor = solved.anchors[prop.anchor];
    if (!anchor) continue;
    const ps = (prop.scale ?? 1) * layer.scale;
    ctx.save();
    ctx.translate(anchor.x, anchor.y);

    if (prop.kind === 'pointer') {
      ctx.rotate(-anchor.angle + Math.PI * 0.35);
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(0, -110 * ps);
      ctx.strokeStyle = prop.color;
      ctx.lineWidth = 6 * ps;
      ctx.lineCap = 'round';
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(0, -116 * ps, 10 * ps, 0, Math.PI * 2);
      ctx.fillStyle = prop.color;
      ctx.fill();
    } else if (prop.kind === 'card') {
      drawRoundedRectPath(ctx, -64 * ps, -46 * ps, 128 * ps, 52 * ps, 12 * ps);
      ctx.fillStyle = '#18181B';
      ctx.fill();
      ctx.strokeStyle = prop.color;
      ctx.lineWidth = 3 * ps;
      ctx.stroke();
      if (prop.label) {
        ctx.font = resolveCanvasFontString('Space Grotesk', 20 * ps, 700);
        ctx.fillStyle = prop.color;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(prop.label, 0, -20 * ps);
      }
    } else if (prop.kind === 'orb') {
      ctx.beginPath();
      ctx.arc(0, -14 * ps, 20 * ps, 0, Math.PI * 2);
      ctx.fillStyle = prop.color;
      ctx.fill();
      ctx.beginPath();
      ctx.arc(-6 * ps, -20 * ps, 6 * ps, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(255,255,255,0.6)';
      ctx.fill();
    } else if (prop.kind === 'spark') {
      ctx.strokeStyle = prop.color;
      ctx.lineWidth = 4 * ps;
      ctx.lineCap = 'round';
      for (let k = 0; k < 5; k++) {
        const a = -Math.PI * 0.85 + (k / 4) * Math.PI * 0.7;
        ctx.beginPath();
        ctx.moveTo(Math.cos(a) * 14 * ps, Math.sin(a) * 14 * ps - 8 * ps);
        ctx.lineTo(Math.cos(a) * 30 * ps, Math.sin(a) * 30 * ps - 8 * ps);
        ctx.stroke();
      }
    }

    ctx.restore();
  }

  ctx.restore();
}

function drawSplitCompareLayer(
  ctx: AnyCanvas2DContext,
  layer: EvaluatedSplitCompareLayer,
): void {
  const halfW = layer.width * 0.5;
  const halfH = layer.height * 0.5;
  const splitX = -halfW + layer.width * layer.splitRatio;

  ctx.save();
  ctx.globalAlpha = layer.transform.opacity;
  ctx.translate(layer.transform.x, layer.transform.y);
  ctx.scale(layer.transform.scaleX, layer.transform.scaleY);

  // Outer card clip
  drawRoundedRectPath(ctx, -halfW, -halfH, layer.width, layer.height, 26);
  ctx.save();
  ctx.clip();

  // Left background panel
  ctx.fillStyle = layer.leftBg;
  ctx.fillRect(-halfW, -halfH, splitX + halfW, layer.height);

  // Right background panel
  ctx.fillStyle = layer.rightBg;
  ctx.fillRect(splitX, -halfH, halfW - splitX, layer.height);

  // Headers
  ctx.font = resolveCanvasFontString('Space Grotesk', 30, 700);
  ctx.textBaseline = 'middle';

  ctx.fillStyle = layer.leftColor;
  ctx.textAlign = 'left';
  ctx.fillText(layer.leftTitle, -halfW + 34, -halfH + 54);

  ctx.font = resolveCanvasFontString('Inter', 20, 600);
  ctx.fillStyle = 'rgba(244,244,245,0.72)';
  ctx.fillText(layer.leftBadge, -halfW + 34, -halfH + 92);

  ctx.font = resolveCanvasFontString('Space Grotesk', 30, 700);
  ctx.fillStyle = layer.rightColor;
  ctx.textAlign = 'right';
  ctx.fillText(layer.rightTitle, halfW - 34, -halfH + 54);

  ctx.font = resolveCanvasFontString('Inter', 20, 600);
  ctx.fillStyle = 'rgba(244,244,245,0.72)';
  ctx.fillText(layer.rightBadge, halfW - 34, -halfH + 92);

  // Animated vertical divider line (drawn before centered metric labels so text stays crisp)
  ctx.beginPath();
  ctx.moveTo(splitX, -halfH);
  ctx.lineTo(splitX, halfH);
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.34)';
  ctx.lineWidth = 3;
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(splitX, halfH - 28, 14, 0, Math.PI * 2);
  ctx.fillStyle = '#FAFAFA';
  ctx.fill();
  ctx.beginPath();
  ctx.arc(splitX, halfH - 28, 5, 0, Math.PI * 2);
  ctx.fillStyle = '#18181B';
  ctx.fill();

  // Metric comparison bars
  const startY = -halfH + 158;
  const rowGap = Math.min(118, (layer.height - 210) / Math.max(1, layer.bars.length));

  layer.bars.forEach((bar, idx) => {
    const rowY = startY + idx * rowGap;
    const progress = clamp(layer.revealProgress * 1.25 - idx * 0.14, 0, 1);
    const eased = applyEasing('easeOutQuart', progress);

    // Label centered with dark backing so divider line never strikes through text
    ctx.font = resolveCanvasFontString('Inter', 21, 600);
    const labelW = ctx.measureText(bar.label).width + 26;
    drawRoundedRectPath(ctx, -labelW * 0.5, rowY - 16, labelW, 32, 8);
    ctx.fillStyle = 'rgba(12, 12, 16, 0.85)';
    ctx.fill();

    ctx.fillStyle = '#F4F4F5';
    ctx.textAlign = 'center';
    ctx.fillText(bar.label, 0, rowY);

    const trackY = rowY + 28;
    const barH = 26;
    const leftAvail = Math.max(40, splitX - (-halfW + 34) - 24);
    const rightAvail = Math.max(40, halfW - 34 - splitX - 24);

    const leftRatio = clamp(bar.leftValue / Math.max(1, bar.maxValue), 0, 1) * eased;
    const rightRatio = clamp(bar.rightValue / Math.max(1, bar.maxValue), 0, 1) * eased;

    // Left bar track & fill
    drawRoundedRectPath(ctx, -halfW + 34, trackY, leftAvail, barH, 8);
    ctx.fillStyle = 'rgba(255,255,255,0.08)';
    ctx.fill();
    drawRoundedRectPath(ctx, -halfW + 34, trackY, Math.max(10, leftAvail * leftRatio), barH, 8);
    ctx.fillStyle = layer.leftColor;
    ctx.fill();

    // Right bar track & fill
    drawRoundedRectPath(ctx, splitX + 24, trackY, rightAvail, barH, 8);
    ctx.fillStyle = 'rgba(255,255,255,0.08)';
    ctx.fill();
    drawRoundedRectPath(ctx, splitX + 24, trackY, Math.max(10, rightAvail * rightRatio), barH, 8);
    ctx.fillStyle = layer.rightColor;
    ctx.fill();

    // Numeric readouts
    ctx.font = resolveCanvasFontString('Space Grotesk', 20, 700);
    ctx.fillStyle = '#FAFAFA';
    ctx.textAlign = 'left';
    ctx.fillText(`${Math.round(bar.leftValue * eased)} ${bar.unit}`, -halfW + 34, trackY + barH + 22);

    ctx.textAlign = 'right';
    ctx.fillText(`${Math.round(bar.rightValue * eased)} ${bar.unit}`, halfW - 34, trackY + barH + 22);
  });

  ctx.restore();

  // Outer hairline stroke
  drawRoundedRectPath(ctx, -halfW, -halfH, layer.width, layer.height, 26);
  ctx.strokeStyle = 'rgba(255,255,255,0.16)';
  ctx.lineWidth = 2.5;
  ctx.stroke();

  ctx.restore();
}

function drawCounterLayer(ctx: AnyCanvas2DContext, layer: EvaluatedCounterLayer): void {
  ctx.save();
  ctx.globalAlpha = layer.transform.opacity;
  ctx.translate(layer.transform.x, layer.transform.y);
  ctx.rotate(layer.transform.rotation);
  ctx.scale(layer.transform.scaleX * layer.scale, layer.transform.scaleY * layer.scale);
  ctx.font = resolveCanvasFontString(layer.fontFamily, layer.fontSize, layer.fontWeight);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = layer.color;
  ctx.shadowColor = layer.color;
  ctx.shadowBlur = 12;
  ctx.fillText(layer.formatted, 0, 0);
  if (layer.label) {
    ctx.shadowBlur = 0;
    ctx.font = resolveCanvasFontString('Inter', Math.max(12, layer.fontSize * 0.28), 600);
    ctx.fillStyle = 'rgba(244,244,245,0.72)';
    ctx.fillText(layer.label, 0, layer.fontSize * 0.78);
  }
  ctx.restore();
}

function drawCalloutLayer(ctx: AnyCanvas2DContext, layer: EvaluatedCalloutLayer): void {
  ctx.save();
  ctx.globalAlpha = layer.transform.opacity;
  const fontSize = 24;
  ctx.font = resolveCanvasFontString('Inter', fontSize, 700);
  const pillWidth = Math.max(96, ctx.measureText(layer.text).width + 36);
  const pillHeight = 48;
  const labelLeft = layer.labelX - pillWidth * 0.5;
  const labelRight = layer.labelX + pillWidth * 0.5;
  const labelBottom = layer.labelY + pillHeight * 0.5;
  const labelTop = layer.labelY - pillHeight * 0.5;
  const attachX = layer.targetX < layer.labelX ? labelLeft : labelRight;
  const attachY = clamp(layer.targetY, labelTop + 8, labelBottom - 8);

  ctx.beginPath();
  ctx.moveTo(layer.targetX, layer.targetY);
  if (layer.elbowStyle === 'angled') {
    const bendX = lerp(layer.targetX, attachX, 0.58);
    ctx.lineTo(bendX, layer.targetY);
    ctx.lineTo(attachX, attachY);
  } else {
    ctx.lineTo(attachX, attachY);
  }
  const lineLength = Math.hypot(attachX - layer.targetX, attachY - layer.targetY);
  ctx.setLineDash([lineLength * layer.drawProgress, Math.max(lineLength, 0.01)]);
  ctx.strokeStyle = layer.color;
  ctx.lineWidth = 3;
  ctx.lineCap = 'round';
  ctx.stroke();
  ctx.setLineDash([]);

  const pulse = 1 + 0.16 * Math.sin(layer.time * 7);
  ctx.beginPath();
  ctx.arc(layer.targetX, layer.targetY, 8 * pulse, 0, Math.PI * 2);
  ctx.fillStyle = layer.color;
  ctx.shadowColor = layer.color;
  ctx.shadowBlur = 14;
  ctx.fill();
  ctx.shadowBlur = 0;

  drawRoundedRectPath(ctx, labelLeft, labelTop, pillWidth, pillHeight, 14);
  ctx.fillStyle = '#09090B';
  ctx.fill();
  ctx.strokeStyle = layer.color;
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.fillStyle = '#FAFAFA';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(layer.text, layer.labelX, layer.labelY);
  ctx.restore();
}

function drawFxLayer(ctx: AnyCanvas2DContext, layer: EvaluatedFxLayer, time: number): void {
  const p = layer.progress;
  const fade = 1 - applyEasing('easeInOutCubic', p);
  ctx.save();
  ctx.globalAlpha = layer.transform.opacity * fade;
  ctx.translate(layer.x, layer.y);
  ctx.strokeStyle = layer.color;
  ctx.fillStyle = layer.color;
  ctx.lineWidth = Math.max(2, layer.radius * 0.035);
  ctx.shadowColor = layer.color;
  ctx.shadowBlur = 16;

  if (layer.variant === 'pulse_rings') {
    for (let i = 0; i < 3; i++) {
      const phase = (p + i / 3) % 1;
      ctx.beginPath();
      ctx.arc(0, 0, layer.radius * phase, 0, Math.PI * 2);
      ctx.globalAlpha = layer.transform.opacity * (1 - phase) * 0.8;
      ctx.stroke();
    }
  } else if (layer.variant === 'scan_beam') {
    const y = lerp(-layer.radius, layer.radius, p);
    ctx.beginPath();
    ctx.moveTo(-layer.radius, y);
    ctx.lineTo(layer.radius, y);
    ctx.lineWidth = Math.max(3, layer.radius * 0.08);
    ctx.stroke();
  } else {
    const count = layer.variant === 'starburst' ? Math.max(8, layer.count) : layer.count;
    for (let i = 0; i < count; i++) {
      const angle = (i / count) * Math.PI * 2 + hash01(layer.seed, i) * 0.22;
      if (layer.variant === 'starburst') {
        ctx.beginPath();
        ctx.moveTo(Math.cos(angle) * layer.radius * 0.22, Math.sin(angle) * layer.radius * 0.22);
        ctx.lineTo(Math.cos(angle) * layer.radius * (0.45 + p * 0.55), Math.sin(angle) * layer.radius * (0.45 + p * 0.55));
        ctx.stroke();
      } else {
        const distance = layer.radius * p * (0.45 + hash01(layer.seed, i + 71) * 0.55);
        const size = Math.max(2, layer.radius * (0.035 + 0.02 * Math.sin(time * 16 + i)));
        ctx.beginPath();
        ctx.arc(Math.cos(angle) * distance, Math.sin(angle) * distance, size, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }
  ctx.restore();
}

function drawContainerLayer(
  ctx: AnyCanvas2DContext,
  layer: EvaluatedContainerLayer,
  frame: EvaluatedFrame,
  profile: RenderProfile,
): void {
  ctx.save();
  ctx.translate(layer.transform.x, layer.transform.y);
  ctx.rotate(layer.transform.rotation);
  ctx.scale(layer.transform.scaleX, layer.transform.scaleY);
  if (layer.clip) {
    drawRoundedRectPath(ctx, -layer.width / 2, -layer.height / 2, layer.width, layer.height,
      typeof layer.clip === 'object' ? layer.clip.radius ?? 0 : 0);
    ctx.clip();
  }
  for (const child of layer.children) drawLayer(ctx, child, frame, profile);
  ctx.restore();
}

function drawLayer(
  ctx: AnyCanvas2DContext,
  layer: EvaluatedLayer,
  frame: EvaluatedFrame,
  profile: RenderProfile,
): void {
  switch (layer.type) {
    case 'group':
    case 'stack':
      drawContainerLayer(ctx, layer, frame, profile);
      break;
    case 'background':
      drawBackgroundLayer(ctx, layer, frame.width, frame.height, profile);
      break;
    case 'shape':
      drawShapeLayer(ctx, layer, profile);
      break;
    case 'text':
      drawTextLayer(ctx, layer, layer.sceneTime);
      break;
    case 'plane25d':
      drawPlane25DLayer(ctx, layer, profile);
      break;
    case 'solid25d':
      drawSolid25DLayer(ctx, layer, profile);
      break;
    case 'rig':
      drawRigLayer(ctx, layer, profile);
      break;
    case 'splitCompare':
      drawSplitCompareLayer(ctx, layer);
      break;
    case 'counter':
      drawCounterLayer(ctx, layer);
      break;
    case 'callout':
      drawCalloutLayer(ctx, layer);
      break;
    case 'fx':
      drawFxLayer(ctx, layer, layer.sceneTime);
      break;
  }
}

/**
 * Pure frame renderer accepting either a browser CanvasRenderingContext2D or
 * Worker OffscreenCanvasRenderingContext2D.
 * Scales seamlessly from virtual scene dimensions (e.g. 1080x1920) to actual backing canvas pixels.
 */
function drawSingleFrame(
  ctx: AnyCanvas2DContext,
  frame: EvaluatedFrame,
  profile: RenderProfile,
  clear = true,
): void {
  const targetWidth = ctx.canvas.width;
  const targetHeight = ctx.canvas.height;
  if (targetWidth <= 0 || targetHeight <= 0) return;

  ctx.save();
  if (clear) {
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, targetWidth, targetHeight);
  }

  const scaleX = targetWidth / frame.width;
  const scaleY = targetHeight / frame.height;
  ctx.scale(scaleX, scaleY);

  // Backgrounds default to screen-locked; an explicit parallax factor adds a camera-following layer.
  const bgLayers: EvaluatedLayer[] = [];
  const worldLayers: EvaluatedLayer[] = [];
  const pinnedLayers: EvaluatedLayer[] = [];

  for (let i = 0; i < frame.layers.length; i++) {
    const l = frame.layers[i];
    if (l.type === 'background') bgLayers.push(l);
    else if (l.screenSpace) pinnedLayers.push(l);
    else worldLayers.push(l);
  }

  for (let i = 0; i < bgLayers.length; i++) {
    const background = bgLayers[i];
    if (background.type === 'background' && background.parallax > 0) {
      ctx.save();
      const amount = background.parallax;
      const cx = frame.width * 0.5;
      const cy = frame.height * 0.5;
      ctx.translate(cx, cy);
      ctx.rotate(frame.camera.rotation * amount);
      const parallaxZoom = Math.max(1.02, 1 + (frame.camera.zoom - 1) * amount);
      ctx.scale(parallaxZoom, parallaxZoom);
      ctx.translate(-cx - frame.camera.x * amount, -cy - frame.camera.y * amount);
      drawLayer(ctx, background, frame, profile);
      ctx.restore();
    } else {
      drawLayer(ctx, background, frame, profile);
    }
  }

  // Apply virtual camera around stage center to world nodes.
  ctx.save();
  const cx = frame.width * 0.5;
  const cy = frame.height * 0.5;
  ctx.translate(cx, cy);
  ctx.rotate(frame.camera.rotation);
  ctx.scale(frame.camera.zoom, frame.camera.zoom);
  ctx.translate(-cx - frame.camera.x, -cy - frame.camera.y);

  for (let i = 0; i < worldLayers.length; i++) {
    drawLayer(ctx, worldLayers[i], frame, profile);
  }

  ctx.restore();
  for (let i = 0; i < pinnedLayers.length; i++) {
    drawLayer(ctx, pinnedLayers[i], frame, profile);
  }
  ctx.restore();
}

export function drawEvaluatedFrame(
  ctx: AnyCanvas2DContext,
  frame: EvaluatedFrame,
  _assets: RenderAssets,
  profile: RenderProfile,
): void {
  const transition = frame.transition;
  if (!transition) {
    drawSingleFrame(ctx, frame, profile);
    return;
  }
  if (transition.type === 'cut') {
    drawSingleFrame(ctx, transition.progress < 1 ? transition.outgoing : frame, profile);
    return;
  }

  drawSingleFrame(ctx, transition.outgoing, profile);
  ctx.save();
  const { progress } = transition;
  if (transition.type === 'fade' || transition.type === 'zoom_punch') {
    ctx.globalAlpha *= progress;
  } else if (transition.type === 'wipe_left') {
    ctx.beginPath();
    ctx.rect(0, 0, ctx.canvas.width * progress, ctx.canvas.height);
    ctx.clip();
  } else if (transition.type === 'wipe_up') {
    const revealHeight = ctx.canvas.height * progress;
    ctx.beginPath();
    ctx.rect(0, ctx.canvas.height - revealHeight, ctx.canvas.width, revealHeight);
    ctx.clip();
  }

  let incoming = frame;
  if (transition.type === 'zoom_punch') {
    incoming = {
      ...frame,
      camera: {
        ...frame.camera,
        zoom: frame.camera.zoom * (1.18 - progress * 0.18),
      },
    };
  }
  drawSingleFrame(ctx, incoming, profile, false);
  ctx.restore();
}

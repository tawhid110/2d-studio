import { useEffect, useRef } from 'react';

import { evalSceneAt, getDocumentDuration } from '../../../core/evaluate';
import { RENDER_PROFILES } from '../../../core/governor';
import { drawEvaluatedFrame } from '../../../core/render';
import { parseDsl } from '../../../dsl';

export interface LiveCardCanvasProps {
  dsl: string;
  title: string;
}

export function LiveCardCanvas({ dsl, title }: LiveCardCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const parsed = parseDsl(dsl);
    const doc = parsed.doc;
    const canvas = canvasRef.current;
    if (!doc || !canvas) return;
    const ctx = canvas.getContext('2d', { alpha: false });
    if (!ctx) return;

    const scale = 0.25;
    const w = Math.max(120, Math.round(doc.width * scale));
    const h = Math.max(120, Math.round(doc.height * scale));
    canvas.width = w;
    canvas.height = h;

    const duration = getDocumentDuration(doc);
    let raf = 0;
    let startMs = performance.now();
    let lastDrawMs = 0;

    const draw = (now: number) => {
      // Animate at ~12fps inside feed cards to stay ultra-lightweight on mobile GPUs
      if (now - lastDrawMs >= 85) {
        lastDrawMs = now;
        const elapsed = ((now - startMs) / 1000) % Math.max(0.5, duration);
        const frame = evalSceneAt(doc, elapsed);
        drawEvaluatedFrame(ctx, frame, {}, RENDER_PROFILES.eco);
      }
      raf = requestAnimationFrame(draw);
    };

    const initial = evalSceneAt(doc, Math.min(1.0, duration * 0.35));
    drawEvaluatedFrame(ctx, initial, {}, RENDER_PROFILES.eco);
    raf = requestAnimationFrame(draw);

    return () => cancelAnimationFrame(raf);
  }, [dsl]);

  return (
    <canvas
      ref={canvasRef}
      aria-label={`${title} animated preview`}
      className="block w-full h-full object-contain bg-zinc-950"
    />
  );
}

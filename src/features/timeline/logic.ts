import { getDocumentDuration } from '../../core/evaluate';
import type { LayerSpec, SceneDocument } from '../../core/schema';

export interface TimelineLayerBar {
  id: string;
  type: LayerSpec['type'];
  startSec: number;
  endSec: number;
}

export interface TimelineSfxMarker {
  t: number;
  localT: number;
  kind: string;
}

export interface TimelineSceneBlock {
  index: number;
  id: string;
  startSec: number;
  endSec: number;
  duration: number;
  layers: TimelineLayerBar[];
  sfx: TimelineSfxMarker[];
}

export interface TimelineModel {
  totalDuration: number;
  scenes: TimelineSceneBlock[];
}

export function extractTimelineModel(doc: SceneDocument): TimelineModel {
  const totalDuration = getDocumentDuration(doc);
  if (doc.scenes && doc.scenes.length > 0) {
    const scenes: TimelineSceneBlock[] = [];
    let cursor = 0;
    doc.scenes.forEach((seg, index) => {
      const startSec = cursor;
      const endSec = cursor + seg.duration;
      const layers: TimelineLayerBar[] = seg.layers
        .filter((l) => l.type !== 'background')
        .map((l) => ({
          id: l.id,
          type: l.type,
          startSec: startSec + (l.startTime ?? 0),
          endSec: startSec + Math.min(seg.duration, l.endTime ?? seg.duration),
        }));
      const sfx: TimelineSfxMarker[] = (seg.audioCues ?? []).map((cue) => ({
        t: startSec + cue.t,
        localT: cue.t,
        kind: cue.kind,
      }));
      scenes.push({
        index,
        id: seg.id,
        startSec,
        endSec,
        duration: seg.duration,
        layers,
        sfx,
      });
      cursor = endSec;
    });
    return { totalDuration, scenes };
  }

  const layers: TimelineLayerBar[] = (doc.layers ?? [])
    .filter((l) => l.type !== 'background')
    .map((l) => ({
      id: l.id,
      type: l.type,
      startSec: l.startTime ?? 0,
      endSec: Math.min(totalDuration, l.endTime ?? totalDuration),
    }));
  const sfx: TimelineSfxMarker[] = (doc.audioCues ?? []).map((cue) => ({
    t: cue.t,
    localT: cue.t,
    kind: cue.kind,
  }));

  return {
    totalDuration,
    scenes: [
      {
        index: 0,
        id: doc.title || 'Main Scene',
        startSec: 0,
        endSec: totalDuration,
        duration: totalDuration,
        layers,
        sfx,
      },
    ],
  };
}

export function resolveActiveSceneAtTime(
  model: TimelineModel,
  timeSec: number,
): { sceneIndex: number; localTimeSec: number } {
  for (const scene of model.scenes) {
    if (timeSec >= scene.startSec && timeSec <= scene.endSec) {
      return {
        sceneIndex: scene.index,
        localTimeSec: Math.max(0, timeSec - scene.startSec),
      };
    }
  }
  const last = model.scenes[model.scenes.length - 1];
  return {
    sceneIndex: last ? last.index : 0,
    localTimeSec: 0,
  };
}

/**
 * Generates timed kinetic word-by-word caption DSL directives from a short script.
 */
export function generateKineticCaptionDsl(
  scriptText: string,
  durationSec: number,
  options?: { wordsPerChunk?: number; y?: number; startOffsetSec?: number; indent?: string },
): string {
  const words = scriptText
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (words.length === 0) return '';

  const chunkSize = Math.max(1, Math.min(4, options?.wordsPerChunk ?? 2));
  const chunks: string[] = [];
  for (let i = 0; i < words.length; i += chunkSize) {
    chunks.push(words.slice(i, i + chunkSize).join(' '));
  }

  const startOffset = Math.max(0, options?.startOffsetSec ?? 0.1);
  const usable = Math.max(0.4, durationSec - startOffset - 0.1);
  const step = usable / chunks.length;
  const y = options?.y ?? 0.78;
  const indent = options?.indent ?? '  ';

  return chunks
    .map((chunk, idx) => {
      const s = Number((startOffset + idx * step).toFixed(2));
      const e = Number((startOffset + (idx + 1) * step).toFixed(2));
      const escaped = chunk.replace(/\\/g, '\\\\').replace(/"/g, '\\"');
      const color = idx % 2 === 0 ? '#FDE047' : '#F8FAFC';
      return `${indent}TEXT "${escaped}" x=0.5 y=${y} fontSize=0.052 color="${color}" backdrop="rgba(9,9,11,0.78)" start=${s} end=${e} enter=pop enterDur=0.14`;
    })
    .join('\n');
}

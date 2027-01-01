import type { ForgeDiagnostic } from './diagnostics';
import { evalSceneAt, getDocumentDuration, type EvaluatedLayer } from './evaluate';
import { getNormalizedStageSafeZones } from './layout';
import { migrateSceneDocument, type LayerSpec, type SceneDocument, type SceneSegment } from './schema';

export type LayoutDiagnosticCode =
  | 'LAYOUT_CAPTION_OVERLAP'
  | 'LAYOUT_HEADER_OVERLAP'
  | 'LAYOUT_OFFSCREEN_CLIP'
  | 'LAYOUT_STACK_OVERFLOW'
  | 'LAYOUT_SIBLING_OVERLAP'
  | 'LAYOUT_3D_PROXIMITY'
  | 'LAYOUT_MISSING_ASSET';

export interface CheckSceneLayoutOptions {
  availableAssetIds?: ReadonlySet<string>;
}

export interface LayoutDiagnostic extends ForgeDiagnostic {
  stage: 'LAYOUT';
  code: LayoutDiagnosticCode;
  severity: 'error' | 'warning';
  sceneId: string;
  nodeId: string;
  t: number;
  path: string;
  message: string;
  fixHint: string;
}

interface ActiveNode {
  evaluated: EvaluatedLayer;
  source: LayerSpec;
  parentId: string;
  clipped: boolean;
}

const NORMALIZED_SIZE_LAYER_TYPES = new Set<LayerSpec['type']>([
  'mockup',
  'code_block',
  'speech_bubble',
  'gauge',
  'image',
  'group',
  'stack',
]);

function fmt(value: number): string {
  return Number(value.toFixed(2)).toString();
}

function usesNormalizedPosition(node: ActiveNode): boolean {
  return (
    node.source.type === 'group' ||
    node.source.type === 'stack' ||
    node.parentId !== ''
  );
}

function positionFieldLabel(node: ActiveNode, axis: 'x' | 'y'): string {
  if (node.source.type === 'group' || node.source.type === 'stack') {
    return axis;
  }
  if (node.source.type === 'fx') {
    return axis;
  }
  if (node.source.type === 'callout') {
    return axis === 'x' ? 'targetX/labelX' : 'targetY/labelY';
  }
  return axis === 'x' ? 'transform.x' : 'transform.y';
}

function formatPositionDeltaHint(
  node: ActiveNode,
  axis: 'x' | 'y',
  normDelta: number,
  stageWidth: number,
  stageHeight: number,
): string {
  const field = positionFieldLabel(node, axis);
  if (usesNormalizedPosition(node)) {
    const scope = node.parentId !== '' ? 'normalized 0..1 inside container' : 'normalized 0..1';
    return `${field} by at least ${fmt(normDelta)} (${scope})`;
  }
  const axisPx = axis === 'x' ? stageWidth : stageHeight;
  const pxDelta = Math.max(1, Math.ceil(normDelta * axisPx));
  if (NORMALIZED_SIZE_LAYER_TYPES.has(node.source.type)) {
    return `${field} by at least ${pxDelta}px (top-level ${field} is px; width/height are normalized 0..1)`;
  }
  return `${field} by at least ${pxDelta}px (${fmt(normDelta)} of ${axis === 'x' ? 'stage width' : 'stage height'}; top-level ${field} is px)`;
}

function formatHeightUnitHint(node: ActiveNode): string {
  if (NORMALIZED_SIZE_LAYER_TYPES.has(node.source.type) || node.parentId !== '') {
    return 'reduce height (normalized 0..1)';
  }
  return 'reduce height (px)';
}

function formatPairPositionHint(a: ActiveNode, b: ActiveNode): string {
  const aNorm = usesNormalizedPosition(a);
  const bNorm = usesNormalizedPosition(b);
  if (aNorm && bNorm) return 'x/y (normalized 0..1)';
  if (!aNorm && !bNorm) return 'transform.x/y (px)';
  return 'position coordinates (top-level transform.x/y in px, container/grouped x/y in 0..1)';
}

function rectsIntersect(
  a: { x: number; y: number; width: number; height: number },
  b: { x: number; y: number; width: number; height: number },
): boolean {
  return a.x < b.x + b.width && a.x + a.width > b.x &&
    a.y < b.y + b.height && a.y + a.height > b.y;
}

function flattenLayers(
  evaluated: EvaluatedLayer[],
  sources: LayerSpec[],
  parentId = '',
  clipped = false,
): ActiveNode[] {
  const sourceById = new Map<string, LayerSpec>();
  const visit = (layers: LayerSpec[]) => layers.forEach((layer) => {
    sourceById.set(layer.id, layer);
    if (layer.type === 'group' || layer.type === 'stack') visit(layer.children);
  });
  visit(sources);
  const result: ActiveNode[] = [];
  for (const node of evaluated) {
    const source = sourceById.get(node.id);
    if (!source) continue;
    result.push({ evaluated: node, source, parentId, clipped });
    if ((node.type === 'group' || node.type === 'stack') && (source.type === 'group' || source.type === 'stack')) {
      result.push(...flattenLayers(node.children, source.children, node.id, clipped || Boolean(node.clip)));
    }
  }
  return result;
}

function collectTimes(layers: LayerSpec[], duration: number): number[] {
  const times = new Set<number>();
  for (let t = 0; t <= duration + 1e-8; t += 0.5) times.add(Math.min(t, duration));
  times.add(Math.min(0.05, duration * 0.5));
  times.add(duration * 0.5);
  times.add(Math.max(0, duration - 0.05));
  const visit = (layer: LayerSpec, offset = 0) => {
    if (layer.startTime !== undefined) times.add(layer.startTime + offset);
    if (layer.endTime !== undefined) times.add(layer.endTime + offset);
    const walk = (value: unknown) => {
      if (Array.isArray(value)) {
        for (const item of value) walk(item);
      } else if (typeof value === 'object' && value !== null) {
        const record = value as Record<string, unknown>;
        if (typeof record.t === 'number' && typeof record.value === 'number') times.add(record.t + offset);
        for (const child of Object.values(record)) walk(child);
      }
    };
    walk(layer);
    if (layer.type === 'group' || layer.type === 'stack') {
      const childOffset = offset + (layer.type === 'group' ? layer.timeOffset ?? 0 : 0);
      layer.children.forEach((child) => visit(child, childOffset));
    }
  };
  layers.forEach(visit);
  const sorted = [...times].filter((t) => t >= 0 && t <= duration).sort((a, b) => a - b);
  const deduped: number[] = [];
  for (const time of sorted) {
    if (deduped.length === 0 || time - deduped[deduped.length - 1] > 0.02) deduped.push(time);
  }
  if (deduped.length <= 24) return deduped;
  return Array.from({ length: 24 }, (_, i) => deduped[Math.round(i * (deduped.length - 1) / 23)]);
}

function sceneDocument(doc: SceneDocument, scene: SceneSegment | undefined): SceneDocument {
  if (!scene) return doc;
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
  return {
    ...doc,
    id: scene.id,
    duration: scene.duration,
    camera: scene.camera ?? doc.camera,
    transitionIn: scene.transitionIn,
    theme: scene.theme ?? doc.theme,
    hideCaptionBar: scene.hideCaptionBar ?? doc.hideCaptionBar,
    layers: [
      ...(background ? [background] : []),
      ...(scene.header ? [scene.header] : []),
      ...scene.layers,
      ...(scene.caption && !(scene.hideCaptionBar ?? doc.hideCaptionBar) ? [scene.caption] : []),
    ],
  };
}

function stackOverflow(
  layer: LayerSpec,
  stageWidth: number,
  stageHeight: number,
): { needed: number; available: number } | null {
  if (layer.type !== 'stack' || layer.wrap || layer.visible === false) return null;
  const visibleChildren = layer.children.filter((child) => child.visible !== false);
  const horizontal = layer.direction === 'row';
  const axisSize = horizontal ? stageWidth : stageHeight;
  const available = (horizontal ? layer.width : layer.height) * axisSize;
  const padding = Array.isArray(layer.padding)
    ? (horizontal ? layer.padding[0] : layer.padding[1])
    : layer.padding ?? 0;
  const needed = visibleChildren.reduce((sum, child) =>
    sum + (child.layout?.basis ?? 0) * axisSize, 0) +
    Math.max(0, visibleChildren.length - 1) * (layer.gap ?? 0) * axisSize +
    2 * padding * axisSize;
  return needed > available ? { needed, available } : null;
}

export function checkSceneLayout(
  rawDoc: SceneDocument,
  options?: CheckSceneLayoutOptions,
): LayoutDiagnostic[] {
  const doc = migrateSceneDocument(rawDoc) as SceneDocument;
  const scenes = doc.scenes?.length
    ? doc.scenes
    : [{ id: doc.id, duration: getDocumentDuration(doc), layers: doc.layers ?? [], camera: doc.camera, transitionIn: doc.transitionIn }];
  const diagnostics = new Map<string, LayoutDiagnostic & { weight: number }>();
  const push = (diagnostic: LayoutDiagnostic, weight: number) => {
    const key = `${diagnostic.sceneId}\u0000${diagnostic.nodeId}\u0000${diagnostic.code}`;
    const prior = diagnostics.get(key);
    if (!prior || weight > prior.weight) diagnostics.set(key, { ...diagnostic, weight });
  };

  if (options?.availableAssetIds) {
    for (const track of doc.audioTracks ?? []) {
      if (!options.availableAssetIds.has(track.assetId)) {
        const fixHint = `Upload an audio asset with id "${track.assetId}" in the Assets drawer or remove AUDIO_TRACK.`;
        push({
          stage: 'LAYOUT',
          code: 'LAYOUT_MISSING_ASSET',
          severity: 'warning',
          sceneId: doc.id,
          nodeId: track.id,
          t: track.startSec ?? 0,
          path: `audioTracks.${track.id}`,
          fixHint,
          message: `LAYOUT_MISSING_ASSET: audio track "${track.id}" references missing asset "${track.assetId}". Fix: ${fixHint}`,
        }, 1);
      }
    }
  }

  scenes.forEach((scene) => {
    const localDoc = sceneDocument(doc, scene);
    const layers = localDoc.layers ?? [];
    const safeZones = getNormalizedStageSafeZones(doc.width / doc.height > 1 ? '16:9' : '9:16');
    const samples = collectTimes(layers, scene.duration);
    const captionSource = (scene.hideCaptionBar ?? doc.hideCaptionBar) ? undefined : scene.caption;
    const headerSource = scene.header;
    for (const t of samples) {
      const stamp = `[scene "${scene.id}" @ t=${fmt(t)}s] `;
      const evaluated = evalSceneAt(localDoc, t);
      const nodes = flattenLayers(evaluated.layers, layers);
      const caption = captionSource
        ? nodes.find((node) => node.source.id === captionSource.id)?.evaluated.bounds
        : undefined;
      const header = headerSource
        ? nodes.find((node) => node.source.id === headerSource.id)?.evaluated.bounds
        : safeZones.topHeader;
      const active = nodes.filter(({ evaluated: node, source }) =>
        node.bounds && node.transform.opacity > 0.001 &&
        source.id !== captionSource?.id && source.id !== headerSource?.id,
      );
      for (const node of active) {
        const bounds = node.evaluated.bounds!;
        const role = node.source.role ?? (node.source.type === 'background' ? 'background' : 'content');
        const nodePath = `${scene.id}.${node.source.id}`;
        if ((role === 'content' || role === 'footer') && caption && rectsIntersect(bounds, caption)) {
          const bottom = bounds.y + bounds.height;
          const delta = Math.max(0, bottom - caption.y);
          const fixHint = `Decrease ${formatPositionDeltaHint(node, 'y', delta, doc.width, doc.height)}, ${formatHeightUnitHint(node)}, or move into a center stack.`;
          push({
            stage: 'LAYOUT',
            code: 'LAYOUT_CAPTION_OVERLAP',
            severity: 'error',
            sceneId: scene.id,
            nodeId: node.source.id,
            t,
            path: nodePath,
            fixHint,
            message: `${stamp}LAYOUT_CAPTION_OVERLAP on "${node.source.id}" (bottom=${fmt(bottom)} > captionTop=${fmt(caption.y)}). Fix: ${fixHint}`,
          }, delta);
        }
        if (role === 'content' && header && rectsIntersect(bounds, header)) {
          const delta = Math.max(0, header.y + header.height - bounds.y);
          const fixHint = `Increase ${formatPositionDeltaHint(node, 'y', delta, doc.width, doc.height)}.`;
          push({
            stage: 'LAYOUT',
            code: 'LAYOUT_HEADER_OVERLAP',
            severity: 'warning',
            sceneId: scene.id,
            nodeId: node.source.id,
            t,
            path: nodePath,
            fixHint,
            message: `${stamp}LAYOUT_HEADER_OVERLAP on "${node.source.id}" (top=${fmt(bounds.y)} < headerBottom=${fmt(header.y + header.height)}). Fix: ${fixHint}`,
          }, delta);
        }
        if (role === 'content' && !node.clipped) {
          const area = Math.max(1e-9, bounds.width * bounds.height);
          const insideWidth = Math.max(0, Math.min(bounds.x + bounds.width, 1) - Math.max(bounds.x, 0));
          const insideHeight = Math.max(0, Math.min(bounds.y + bounds.height, 1) - Math.max(bounds.y, 0));
          const outside = Math.max(0, area - insideWidth * insideHeight);
          const pct = Math.min(100, outside / area * 100);
          if (pct > 15) {
            const edges: Array<['left' | 'right' | 'top' | 'bottom', number]> = [
              ['left', Math.max(0, -bounds.x)],
              ['right', Math.max(0, bounds.x + bounds.width - 1)],
              ['top', Math.max(0, -bounds.y)],
              ['bottom', Math.max(0, bounds.y + bounds.height - 1)],
            ];
            const [edge, delta] = edges.sort((a, b) => b[1] - a[1])[0];
            const axis: 'x' | 'y' = edge === 'left' || edge === 'right' ? 'x' : 'y';
            const fixHint = `Shift ${formatPositionDeltaHint(node, axis, delta, doc.width, doc.height)} inward or wrap in a clipped group.`;
            push({
              stage: 'LAYOUT',
              code: 'LAYOUT_OFFSCREEN_CLIP',
              severity: 'error',
              sceneId: scene.id,
              nodeId: node.source.id,
              t,
              path: nodePath,
              fixHint,
              message: `${stamp}LAYOUT_OFFSCREEN_CLIP on "${node.source.id}" (${fmt(pct)}% past ${edge} edge). Fix: ${fixHint}`,
            }, outside / area);
          }
        }
      }

      const siblings = new Map<string, ActiveNode[]>();
      for (const node of active) {
        const bucket = siblings.get(node.parentId) ?? [];
        bucket.push(node);
        siblings.set(node.parentId, bucket);
      }
      for (const siblingsAtLevel of siblings.values()) {
        for (let i = 0; i < siblingsAtLevel.length; i++) {
          const a = siblingsAtLevel[i];
          for (let j = i + 1; j < siblingsAtLevel.length; j++) {
            const b = siblingsAtLevel[j];
            if (a.source.allowOverlap || b.source.allowOverlap || a.source.role === 'decoration' || b.source.role === 'decoration') continue;
            const roleA = a.source.role ?? (a.source.type === 'background' ? 'background' : 'content');
            const roleB = b.source.role ?? (b.source.type === 'background' ? 'background' : 'content');
            if (roleA !== 'content' || roleB !== 'content') continue;
            const a3d = a.evaluated.type === 'solid25d' || a.evaluated.type === 'plane25d';
            const b3d = b.evaluated.type === 'solid25d' || b.evaluated.type === 'plane25d';
            if (!rectsIntersect(a.evaluated.bounds!, b.evaluated.bounds!)) continue;
            const pairHint = formatPairPositionHint(a, b);
            const pairNodeId = `${a.source.id},${b.source.id}`;
            if (a3d && b3d) {
              const fixHint = `Separate ${pairHint} so projected boxes do not intersect, or set allowOverlap=true.`;
              push({
                stage: 'LAYOUT',
                code: 'LAYOUT_3D_PROXIMITY',
                severity: 'warning',
                sceneId: scene.id,
                nodeId: pairNodeId,
                t,
                path: `${scene.id}.${pairNodeId}`,
                fixHint,
                message: `${stamp}LAYOUT_3D_PROXIMITY between "${a.source.id}" and "${b.source.id}". Fix: ${fixHint}`,
              }, 1);
            } else {
              const intersection = Math.max(0, Math.min(a.evaluated.bounds!.x + a.evaluated.bounds!.width, b.evaluated.bounds!.x + b.evaluated.bounds!.width) - Math.max(a.evaluated.bounds!.x, b.evaluated.bounds!.x)) *
                Math.max(0, Math.min(a.evaluated.bounds!.y + a.evaluated.bounds!.height, b.evaluated.bounds!.y + b.evaluated.bounds!.height) - Math.max(a.evaluated.bounds!.y, b.evaluated.bounds!.y));
              const smaller = Math.min(a.evaluated.bounds!.width * a.evaluated.bounds!.height, b.evaluated.bounds!.width * b.evaluated.bounds!.height);
              const pct = smaller > 0 ? intersection / smaller * 100 : 0;
              if (pct > 20) {
                const fixHint = `Separate ${pairHint}, place both in a stack, or set allowOverlap=true if intentional.`;
                push({
                  stage: 'LAYOUT',
                  code: 'LAYOUT_SIBLING_OVERLAP',
                  severity: 'warning',
                  sceneId: scene.id,
                  nodeId: pairNodeId,
                  t,
                  path: `${scene.id}.${pairNodeId}`,
                  fixHint,
                  message: `${stamp}LAYOUT_SIBLING_OVERLAP between "${a.source.id}" and "${b.source.id}" (${fmt(pct)}% overlap). Fix: ${fixHint}`,
                }, pct);
              }
            }
          }
        }
      }

      const visitStacks = (items: LayerSpec[]) => {
        for (const layer of items) {
          if (layer.visible === false) continue;
          if (layer.type === 'image' && options?.availableAssetIds && !options.availableAssetIds.has(layer.assetId)) {
            const fixHint = `Upload an image (PNG/WebP/SVG) with assetId "${layer.assetId}" in the Assets drawer.`;
            push({
              stage: 'LAYOUT',
              code: 'LAYOUT_MISSING_ASSET',
              severity: 'warning',
              sceneId: scene.id,
              nodeId: layer.id,
              t: layer.startTime ?? 0,
              path: `${scene.id}.${layer.id}`,
              fixHint,
              message: `${stamp}LAYOUT_MISSING_ASSET on "${layer.id}" (missing image asset "${layer.assetId}"). Fix: ${fixHint}`,
            }, 1);
          }
          const overflow = stackOverflow(layer, doc.width, doc.height);
          if (overflow) {
            const needed = overflow.needed / (layer.type === 'stack' && layer.direction === 'row' ? doc.width : doc.height);
            const available = layer.type === 'stack' ? (layer.direction === 'row' ? layer.width : layer.height) : 0;
            const fixHint = 'Reduce gap/child layout.basis (normalized 0..1), set wrap=true, or increase stack width/height (normalized 0..1).';
            push({
              stage: 'LAYOUT',
              code: 'LAYOUT_STACK_OVERFLOW',
              severity: 'error',
              sceneId: scene.id,
              nodeId: layer.id,
              t,
              path: `${scene.id}.${layer.id}`,
              fixHint,
              message: `${stamp}LAYOUT_STACK_OVERFLOW in stack "${layer.id}" (needs ${fmt(needed)}, available ${fmt(available)} in normalized 0..1). Fix: ${fixHint}`,
            }, needed - available);
          }
          if (layer.type === 'group' || layer.type === 'stack') visitStacks(layer.children);
        }
      };
      visitStacks(layers);
    }
  });
  return [...diagnostics.values()].map(({ weight: _weight, ...diagnostic }) => diagnostic);
}

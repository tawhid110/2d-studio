import type { AspectPreset } from './schema';

export interface LayoutRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface LayoutBounds extends LayoutRect {
  bottomCaption?: LayoutRect;
}

export interface StageSafeZones {
  bounds: LayoutBounds;
  topHeader: LayoutRect;
  centerHero: LayoutRect;
  bottomCaption: LayoutRect;
}

export function getNormalizedStageSafeZones(aspect: AspectPreset): StageSafeZones {
  const width = aspect === '9:16' ? 1080 : 1920;
  const height = aspect === '9:16' ? 1920 : 1080;
  const zones = getStageSafeZones(aspect);
  const normalize = (rect: LayoutRect): LayoutRect => ({
    x: rect.x / width,
    y: rect.y / height,
    width: rect.width / width,
    height: rect.height / height,
  });
  return {
    bounds: { ...normalize(zones.bounds), bottomCaption: normalize(zones.bottomCaption) },
    topHeader: normalize(zones.topHeader),
    centerHero: normalize(zones.centerHero),
    bottomCaption: normalize(zones.bottomCaption),
  };
}

export function getStageSafeZones(aspect: AspectPreset): StageSafeZones {
  if (aspect === '9:16') {
    const bottomCaption = { x: 0, y: 1600, width: 1080, height: 320 };
    return {
      bounds: { x: 0, y: 0, width: 1080, height: 1920, bottomCaption },
      topHeader: { x: 72, y: 72, width: 936, height: 240 },
      centerHero: { x: 72, y: 360, width: 936, height: 1120 },
      bottomCaption,
    };
  }
  const bottomCaption = { x: 0, y: 875, width: 1920, height: 205 };
  return {
    bounds: { x: 0, y: 0, width: 1920, height: 1080, bottomCaption },
    topHeader: { x: 96, y: 48, width: 1728, height: 128 },
    centerHero: { x: 96, y: 200, width: 1728, height: 620 },
    bottomCaption,
  };
}

function overlaps(a: LayoutRect, b: LayoutRect, gap: number): boolean {
  return (
    a.x < b.x + b.width + gap &&
    a.x + a.width + gap > b.x &&
    a.y < b.y + b.height + gap &&
    a.y + a.height + gap > b.y
  );
}

function inside(a: LayoutRect, bounds: LayoutRect): boolean {
  return (
    a.x >= bounds.x &&
    a.y >= bounds.y &&
    a.x + a.width <= bounds.x + bounds.width &&
    a.y + a.height <= bounds.y + bounds.height
  );
}

export function resolveNonOverlappingBoxes<T extends LayoutRect>(
  boxes: readonly T[],
  bounds: LayoutBounds,
  gap: number,
): T[] {
  const safeGap = Math.max(0, Number.isFinite(gap) ? gap : 0);
  const placed: T[] = [];
  const step = Math.max(8, safeGap + 8);

  for (const box of boxes) {
    const maxX = bounds.x + bounds.width - box.width;
    const maxY = bounds.y + bounds.height - box.height;
    const candidates: Array<{ x: number; y: number }> = [
      { x: box.x, y: box.y },
    ];

    for (let y = bounds.y; y <= maxY; y += step) {
      for (let x = bounds.x; x <= maxX; x += step) {
        candidates.push({ x, y });
      }
    }

    let resolved: T | undefined;
    for (const candidate of candidates) {
      const current = { ...box, x: candidate.x, y: candidate.y };
      if (!inside(current, bounds)) continue;
      if (bounds.bottomCaption && overlaps(current, bounds.bottomCaption, 0)) continue;
      if (placed.some((other) => overlaps(current, other, safeGap))) continue;
      resolved = current;
      break;
    }
    if (!resolved) {
      throw new RangeError(`Unable to place layout box within bounds: ${box.width}x${box.height}`);
    }
    placed.push(resolved);
  }

  return placed;
}

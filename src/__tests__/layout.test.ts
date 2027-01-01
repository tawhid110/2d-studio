import { describe, expect, it } from 'vitest';

import { getStageSafeZones, resolveNonOverlappingBoxes, type LayoutRect } from '../core/layout';

function overlaps(a: LayoutRect, b: LayoutRect, gap = 0): boolean {
  return (
    a.x < b.x + b.width + gap &&
    a.x + a.width + gap > b.x &&
    a.y < b.y + b.height + gap &&
    a.y + a.height + gap > b.y
  );
}

describe('safe-zone layout', () => {
  it.each(['9:16', '16:9'] as const)('places boxes without collisions or caption overlap for %s', (aspect) => {
    const zones = getStageSafeZones(aspect);
    const boxes: LayoutRect[] = [
      { x: 80, y: zones.bottomCaption.y - 40, width: 280, height: 150 },
      { x: 100, y: zones.bottomCaption.y - 40, width: 280, height: 150 },
      { x: 120, y: zones.bottomCaption.y - 40, width: 280, height: 150 },
    ];
    const placed = resolveNonOverlappingBoxes(boxes, zones.bounds, 20);

    expect(placed).toHaveLength(boxes.length);
    for (let i = 0; i < placed.length; i++) {
      expect(overlaps(placed[i], zones.bottomCaption)).toBe(false);
      expect(placed[i].x).toBeGreaterThanOrEqual(zones.bounds.x);
      expect(placed[i].y).toBeGreaterThanOrEqual(zones.bounds.y);
      expect(placed[i].x + placed[i].width).toBeLessThanOrEqual(zones.bounds.x + zones.bounds.width);
      expect(placed[i].y + placed[i].height).toBeLessThanOrEqual(zones.bounds.y + zones.bounds.height);
      for (let j = 0; j < i; j++) expect(overlaps(placed[i], placed[j], 20)).toBe(false);
    }
  });
});

import { describe, expect, it } from 'vitest';

import {
  ALL_LEDGER_CATEGORIES,
  ResourceLedger,
  estimateCanvasBytes,
} from '../core/ledger';

describe('ResourceLedger accounting', () => {
  it('tracks all 5 memory categories and calculates total & peak MB accurately', () => {
    expect(ALL_LEDGER_CATEGORIES).toEqual([
      'canvas',
      'imageBitmap',
      'audio',
      'queue',
      'output',
    ]);

    const ledger = new ResourceLedger(64);
    const mb = 1024 * 1024;

    ledger.register('preview', 'canvas', 10 * mb, 'Preview Canvas');
    ledger.register('sprite', 'imageBitmap', 4 * mb, 'Sprite Atlas');
    ledger.register('pcm', 'audio', 2 * mb, 'PCM Chunk');
    ledger.register('enc-q', 'queue', 16 * mb, 'WebCodecs Queue');
    ledger.register('mux-out', 'output', 8 * mb, 'Output Buffer');

    const snap = ledger.getSnapshot();
    expect(snap.totalBytes).toBe(40 * mb);
    expect(snap.totalMB).toBeCloseTo(40, 4);
    expect(snap.peakMB).toBeCloseTo(40, 4);
    expect(snap.overBudget).toBe(false);
    expect(snap.byCategory.canvas).toBe(10 * mb);
    expect(snap.byCategory.imageBitmap).toBe(4 * mb);
    expect(snap.byCategory.audio).toBe(2 * mb);
    expect(snap.byCategory.queue).toBe(16 * mb);
    expect(snap.byCategory.output).toBe(8 * mb);
  });

  it('flags overBudget and retains peakBytes after resources are released', () => {
    const ledger = new ResourceLedger(16);
    const mb = 1024 * 1024;

    ledger.register('c1', 'canvas', 20 * mb);
    expect(ledger.getSnapshot().overBudget).toBe(true);

    ledger.update('c1', 8 * mb);
    expect(ledger.getSnapshot().overBudget).toBe(false);
    expect(ledger.getSnapshot().peakMB).toBeCloseTo(20, 4);

    ledger.releaseCategory('canvas');
    expect(ledger.getTotalBytes()).toBe(0);
    expect(ledger.getSnapshot().peakMB).toBeCloseTo(20, 4);
  });

  it('estimates RGBA8 canvas byte size accurately', () => {
    // 1080 * 1920 * 4 bytes * 2 buffers = 16,588,800 bytes
    expect(estimateCanvasBytes(1080, 1920, 2)).toBe(16_588_800);
  });
});

/**
 * Complete Resource Ledger tracking active memory footprint across:
 *   canvas | imageBitmap | audio | queue | output
 * Built for Android Chrome 8GB RAM / low-spec laptops with explicit budget awareness.
 * Zero React or DOM-only dependencies.
 */

export type LedgerCategory =
  | 'canvas'
  | 'imageBitmap'
  | 'audio'
  | 'queue'
  | 'output';

export const ALL_LEDGER_CATEGORIES: readonly LedgerCategory[] = [
  'canvas',
  'imageBitmap',
  'audio',
  'queue',
  'output',
] as const;

export interface LedgerEntry {
  id: string;
  category: LedgerCategory;
  bytes: number;
  label: string;
  updatedAt: number;
}

export interface LedgerSnapshot {
  totalBytes: number;
  totalMB: number;
  peakBytes: number;
  peakMB: number;
  budgetBytes: number;
  budgetRatio: number;
  overBudget: boolean;
  byCategory: Record<LedgerCategory, number>;
  entryCount: number;
}

const BYTES_PER_MB = 1024 * 1024;

export interface CloseableBitmap {
  close(): void;
  readonly width?: number;
  readonly height?: number;
}

export function estimateCanvasBytes(width: number, height: number, buffers = 2): number {
  const w = Math.max(0, Math.round(width));
  const h = Math.max(0, Math.round(height));
  // RGBA8 = 4 bytes per pixel, multiplied by backing store / double buffer count
  return w * h * 4 * Math.max(1, buffers);
}

export function estimateImageBitmapBytes(width: number, height: number): number {
  const w = Math.max(0, Math.round(width));
  const h = Math.max(0, Math.round(height));
  // Decoded RGBA8 bitmap footprint: 4 bytes per pixel
  return w * h * 4;
}

export class ResourceLedger {
  private readonly entries = new Map<string, LedgerEntry>();
  private readonly bitmaps = new Map<string, CloseableBitmap>();
  private readonly budgetBytes: number;
  private peakBytes = 0;

  constructor(budgetMB = 128) {
    this.budgetBytes = Math.max(8, budgetMB) * BYTES_PER_MB;
  }

  register(id: string, category: LedgerCategory, bytes: number, label = id): LedgerEntry {
    const safeBytes = Math.max(0, Math.round(bytes));
    const entry: LedgerEntry = {
      id,
      category,
      bytes: safeBytes,
      label,
      updatedAt: Date.now(),
    };
    this.entries.set(id, entry);
    this.updatePeak();
    return entry;
  }

  registerImageBitmap(
    id: string,
    bitmap: CloseableBitmap,
    width = bitmap.width ?? 0,
    height = bitmap.height ?? 0,
    label = id,
  ): LedgerEntry {
    const prior = this.bitmaps.get(id);
    if (prior && prior !== bitmap) {
      try {
        prior.close();
      } catch {
        // Ignore already-closed bitmap errors during replacement
      }
    }
    this.bitmaps.set(id, bitmap);
    return this.register(id, 'imageBitmap', estimateImageBitmapBytes(width, height), label);
  }

  update(id: string, bytes: number): boolean {
    const existing = this.entries.get(id);
    if (!existing) return false;
    existing.bytes = Math.max(0, Math.round(bytes));
    existing.updatedAt = Date.now();
    this.updatePeak();
    return true;
  }

  release(id: string): boolean {
    const bitmap = this.bitmaps.get(id);
    if (bitmap) {
      this.bitmaps.delete(id);
      try {
        bitmap.close();
      } catch {
        // Ignore already-closed bitmap errors during eviction
      }
    }
    return this.entries.delete(id);
  }

  releaseCategory(category: LedgerCategory): number {
    let removed = 0;
    for (const [key, entry] of Array.from(this.entries.entries())) {
      if (entry.category === category) {
        this.release(key);
        removed += 1;
      }
    }
    return removed;
  }

  clear(): void {
    for (const bitmap of this.bitmaps.values()) {
      try {
        bitmap.close();
      } catch {
        // Ignore already-closed bitmap errors during clear
      }
    }
    this.bitmaps.clear();
    this.entries.clear();
  }

  getEntry(id: string): LedgerEntry | undefined {
    return this.entries.get(id);
  }

  listEntries(): LedgerEntry[] {
    return Array.from(this.entries.values());
  }

  getCategoryBytes(category: LedgerCategory): number {
    let total = 0;
    for (const entry of this.entries.values()) {
      if (entry.category === category) {
        total += entry.bytes;
      }
    }
    return total;
  }

  getTotalBytes(): number {
    let total = 0;
    for (const entry of this.entries.values()) {
      total += entry.bytes;
    }
    return total;
  }

  getSnapshot(): LedgerSnapshot {
    const byCategory: Record<LedgerCategory, number> = {
      canvas: 0,
      imageBitmap: 0,
      audio: 0,
      queue: 0,
      output: 0,
    };

    let totalBytes = 0;
    for (const entry of this.entries.values()) {
      byCategory[entry.category] += entry.bytes;
      totalBytes += entry.bytes;
    }

    if (totalBytes > this.peakBytes) {
      this.peakBytes = totalBytes;
    }

    return {
      totalBytes,
      totalMB: totalBytes / BYTES_PER_MB,
      peakBytes: this.peakBytes,
      peakMB: this.peakBytes / BYTES_PER_MB,
      budgetBytes: this.budgetBytes,
      budgetRatio: this.budgetBytes > 0 ? totalBytes / this.budgetBytes : 0,
      overBudget: totalBytes > this.budgetBytes,
      byCategory,
      entryCount: this.entries.size,
    };
  }

  private updatePeak(): void {
    const current = this.getTotalBytes();
    if (current > this.peakBytes) {
      this.peakBytes = current;
    }
  }
}

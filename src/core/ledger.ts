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

export function estimateCanvasBytes(width: number, height: number, buffers = 2): number {
  const w = Math.max(0, Math.round(width));
  const h = Math.max(0, Math.round(height));
  // RGBA8 = 4 bytes per pixel, multiplied by backing store / double buffer count
  return w * h * 4 * Math.max(1, buffers);
}

export class ResourceLedger {
  private readonly entries = new Map<string, LedgerEntry>();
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

  update(id: string, bytes: number): boolean {
    const existing = this.entries.get(id);
    if (!existing) return false;
    existing.bytes = Math.max(0, Math.round(bytes));
    existing.updatedAt = Date.now();
    this.updatePeak();
    return true;
  }

  release(id: string): boolean {
    return this.entries.delete(id);
  }

  releaseCategory(category: LedgerCategory): number {
    let removed = 0;
    for (const [key, entry] of this.entries.entries()) {
      if (entry.category === category) {
        this.entries.delete(key);
        removed += 1;
      }
    }
    return removed;
  }

  clear(): void {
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

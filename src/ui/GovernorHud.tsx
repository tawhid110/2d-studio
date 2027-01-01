import type { GovernorMode, GovernorTelemetry } from '../core/governor';
import type { LedgerSnapshot } from '../core/ledger';

export interface GovernorHudProps {
  mode: GovernorMode;
  telemetry: GovernorTelemetry;
  ledgerSnapshot: LedgerSnapshot;
  onModeChange: (mode: GovernorMode) => void;
}

const MODES: readonly { value: GovernorMode; label: string }[] = [
  { value: 'eco', label: 'Eco' },
  { value: 'auto', label: 'Auto' },
  { value: 'high', label: 'High' },
];

export function GovernorHud({
  mode,
  telemetry,
  ledgerSnapshot,
  onModeChange,
}: GovernorHudProps) {
  const tierLabel =
    telemetry.tier === 'eco'
      ? 'Eco'
      : telemetry.tier === 'balanced'
        ? 'Balanced'
        : 'High';

  return (
    <div
      data-testid="governor-hud"
      role="region"
      aria-label="Frame-Time Governor and Resource Ledger"
      className="inline-flex flex-wrap items-center gap-x-3 gap-y-2 rounded-full bg-zinc-900/90 border border-zinc-800 px-3.5 py-1.5 text-xs"
    >
      {/* Live Numeric Readouts */}
      <div className="flex items-center gap-2 font-mono tabular-nums text-zinc-300 whitespace-nowrap">
        <span>
          <strong className="text-zinc-100 font-semibold">{telemetry.fps}</strong> FPS
        </span>
        <span aria-hidden="true" className="text-zinc-700">·</span>
        <span>
          <strong className="text-zinc-100 font-semibold">{telemetry.avgFrameMs.toFixed(1)}</strong> ms
        </span>
        <span aria-hidden="true" className="text-zinc-700">·</span>
        <span
          className={
            telemetry.tier === 'high'
              ? 'text-emerald-400 font-medium'
              : telemetry.tier === 'balanced'
                ? 'text-sky-400 font-medium'
                : 'text-amber-400 font-medium'
          }
        >
          Tier: {tierLabel}
        </span>
        <span aria-hidden="true" className="text-zinc-700">·</span>
        <span
          title={`Canvas ${(ledgerSnapshot.byCategory.canvas / 1048576).toFixed(1)} MB · Audio ${(ledgerSnapshot.byCategory.audio / 1048576).toFixed(1)} MB · Queue ${(ledgerSnapshot.byCategory.queue / 1048576).toFixed(1)} MB · Output ${(ledgerSnapshot.byCategory.output / 1048576).toFixed(1)} MB`}
          className={ledgerSnapshot.overBudget ? 'text-rose-400 font-semibold' : 'text-zinc-300'}
        >
          Ledger <strong className="text-zinc-100">{ledgerSnapshot.totalMB.toFixed(1)}</strong> MB
        </span>
      </div>

      {/* Eco / Auto / High Segmented Toggle */}
      <div
        role="group"
        aria-label="Preview quality governor mode"
        className="flex items-center gap-0.5 rounded-full bg-zinc-950 p-0.5 border border-zinc-800"
      >
        {MODES.map((item) => {
          const active = mode === item.value;
          return (
            <button
              key={item.value}
              type="button"
              aria-pressed={active}
              onClick={() => onModeChange(item.value)}
              className={`min-h-[30px] px-2.5 rounded-full text-xs font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-amber-400 ${
                active
                  ? 'bg-amber-500 text-zinc-950 font-semibold'
                  : 'text-zinc-400 hover:text-zinc-100'
              }`}
            >
              {item.label}
            </button>
          );
        })}
      </div>
    </div>
  );
}

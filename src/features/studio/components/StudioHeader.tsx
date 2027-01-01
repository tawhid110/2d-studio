import { BookOpen, FolderOpen } from 'lucide-react';

import type { GovernorMode } from '../../../core/governor';
import type { AspectPreset } from '../../../core/schema';
import { PWAInstallButton } from '../../pwa';

export interface StudioHeaderProps {
  aspect: AspectPreset;
  governorMode: GovernorMode;
  assetCount?: number;
  onAspectChange: (next: AspectPreset) => void;
  onGovernorModeChange: (next: GovernorMode) => void;
  onOpenAssets?: () => void;
  onOpenGuide?: () => void;
}

const ASPECTS: readonly AspectPreset[] = ['9:16', '16:9'];
const QUALITY_MODES: readonly { value: GovernorMode; label: string }[] = [
  { value: 'eco', label: 'Eco' },
  { value: 'auto', label: 'Auto' },
  { value: 'high', label: 'High' },
];

export function StudioHeader({
  aspect,
  governorMode,
  assetCount = 0,
  onAspectChange,
  onGovernorModeChange,
  onOpenAssets,
  onOpenGuide,
}: StudioHeaderProps) {
  return (
    <header className="sticky top-0 z-20 border-b border-zinc-800/90 bg-zinc-950/95 backdrop-blur-sm">
      <div className="max-w-2xl mx-auto px-2.5 sm:px-4 h-13 flex items-center justify-between gap-1.5 sm:gap-2">
        <h1 className="font-display text-sm sm:text-base font-bold tracking-tight text-zinc-50 whitespace-nowrap shrink-0">
          2D Forge
        </h1>

        <div className="flex items-center gap-1 sm:gap-1.5 shrink-0">
          <PWAInstallButton />

          {onOpenAssets && (
            <button
              type="button"
              data-testid="open-assets-btn"
              onClick={onOpenAssets}
              aria-label={`Open local assets${assetCount > 0 ? ` (${assetCount})` : ''}`}
              className="relative inline-flex items-center justify-center gap-1 min-h-[34px] px-2 sm:px-2.5 rounded-full bg-zinc-900 border border-zinc-800 text-xs font-medium text-zinc-300 hover:text-zinc-50 hover:bg-zinc-800 transition-colors cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-amber-400"
            >
              <FolderOpen className="w-3.5 h-3.5 text-amber-400 shrink-0" />
              <span className="hidden sm:inline">Assets</span>
              {assetCount > 0 && (
                <span className="inline-flex items-center justify-center min-w-[16px] h-4 px-1 rounded-full bg-amber-500/20 text-amber-300 font-mono text-[10px] font-semibold">
                  {assetCount}
                </span>
              )}
            </button>
          )}

          {onOpenGuide && (
            <button
              type="button"
              data-testid="open-ai-guide-btn"
              onClick={onOpenGuide}
              aria-label="Open AI Spec Guide"
              className="inline-flex items-center justify-center gap-1 min-h-[34px] px-2 sm:px-2.5 rounded-full bg-zinc-900 border border-zinc-800 text-xs font-medium text-zinc-300 hover:text-zinc-50 hover:bg-zinc-800 transition-colors cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-amber-400"
            >
              <BookOpen className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
              <span className="sm:hidden">AI</span>
              <span className="hidden sm:inline">AI Guide</span>
            </button>
          )}

          {/* Aspect Ratio Toggle */}
          <div
            role="group"
            aria-label="Aspect ratio"
            className="flex items-center gap-0.5 rounded-lg bg-zinc-900 p-0.5 border border-zinc-800"
          >
            {ASPECTS.map((preset) => {
              const active = aspect === preset;
              return (
                <button
                  key={preset}
                  type="button"
                  aria-pressed={active}
                  onClick={() => onAspectChange(preset)}
                  className={`min-h-[32px] px-1.5 sm:px-2.5 rounded-md text-[11px] sm:text-xs font-mono font-medium transition-colors cursor-pointer whitespace-nowrap focus-visible:outline-2 focus-visible:outline-amber-400 ${
                    active
                      ? 'bg-zinc-800 text-zinc-50'
                      : 'text-zinc-400 hover:text-zinc-100'
                  }`}
                >
                  {preset}
                </button>
              );
            })}
          </div>

          {/* Compact Quality Pill */}
          <div
            role="group"
            aria-label="Preview quality"
            className="flex items-center gap-0.5 rounded-full bg-zinc-900 p-0.5 border border-zinc-800"
          >
            {QUALITY_MODES.map((item) => {
              const active = governorMode === item.value;
              return (
                <button
                  key={item.value}
                  type="button"
                  aria-pressed={active}
                  onClick={() => onGovernorModeChange(item.value)}
                  className={`min-h-[32px] px-1.5 sm:px-2.5 rounded-full text-[11px] sm:text-xs font-medium transition-colors cursor-pointer whitespace-nowrap focus-visible:outline-2 focus-visible:outline-amber-400 ${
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
      </div>
    </header>
  );
}

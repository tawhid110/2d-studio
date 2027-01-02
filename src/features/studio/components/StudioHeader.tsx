import { BookOpen, FolderOpen, Share2 } from 'lucide-react';

import { BRAND } from '../../../shared';
import { AccountMenuButton } from '../../cloud';
import { PWAInstallButton } from '../../pwa';
import type { StudioTab } from './MobileBottomNav';

export interface StudioHeaderProps {
  activeTab: StudioTab;
  assetCount?: number;
  canShare?: boolean;
  onSelectTab: (tab: StudioTab) => void;
  onShareLink?: () => void;
  onOpenAssets?: () => void;
  onOpenGuide?: () => void;
}

const DESKTOP_TABS: readonly { id: StudioTab; label: string }[] = [
  { id: 'studio', label: 'Studio' },
  { id: 'ai', label: 'AI Create' },
  { id: 'feed', label: 'Remix Feed' },
  { id: 'projects', label: 'Projects' },
];

export function StudioHeader({
  activeTab,
  assetCount = 0,
  canShare = false,
  onSelectTab,
  onShareLink,
  onOpenAssets,
  onOpenGuide,
}: StudioHeaderProps) {
  return (
    <header className="sticky top-0 z-30 border-b border-zinc-800/90 bg-zinc-950/95 backdrop-blur-md">
      <div className="max-w-7xl mx-auto px-3 sm:px-6 h-13 flex items-center justify-between gap-4">
        {/* Zone 1: Single-line Brand Wordmark */}
        <button
          type="button"
          onClick={() => onSelectTab('studio')}
          className="font-display text-base font-bold tracking-tight text-zinc-50 whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-amber-400"
        >
          {BRAND.name}
        </button>

        {/* Zone 2: Clean Desktop Navigation Links */}
        <nav
          aria-label="Primary desktop navigation"
          className="hidden md:flex items-center gap-6 text-sm font-medium"
        >
          {DESKTOP_TABS.map((tab) => {
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                data-testid={`desktop-tab-${tab.id}`}
                aria-current={active ? 'page' : undefined}
                onClick={() => onSelectTab(tab.id)}
                className={`py-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer border-b-2 ${
                  active
                    ? 'text-zinc-50 border-amber-400'
                    : 'text-zinc-400 border-transparent hover:text-zinc-100'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </nav>

        {/* Zone 3: Compact Utility, Account & Primary Share Action */}
        <div className="flex items-center gap-1.5 shrink-0">
          <PWAInstallButton />

          {onOpenAssets && (
            <button
              type="button"
              data-testid="open-assets-btn"
              onClick={onOpenAssets}
              aria-label={`Open local assets${assetCount > 0 ? ` (${assetCount})` : ''}`}
              className="inline-flex items-center justify-center gap-1.5 min-h-[38px] px-2.5 rounded-lg bg-zinc-900 border border-zinc-800 text-xs font-medium text-zinc-300 hover:text-zinc-50 hover:bg-zinc-800 transition-colors cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-amber-400"
            >
              <FolderOpen className="w-4 h-4 text-amber-400 shrink-0" />
              <span className="hidden sm:inline">Assets</span>
              {assetCount > 0 && (
                <span className="font-mono text-[11px] text-amber-300 tabular-nums">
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
              aria-label="Open DSL Guide"
              className="inline-flex items-center justify-center gap-1.5 min-h-[38px] px-2.5 rounded-lg bg-zinc-900 border border-zinc-800 text-xs font-medium text-zinc-300 hover:text-zinc-50 hover:bg-zinc-800 transition-colors cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-amber-400"
            >
              <BookOpen className="w-4 h-4 text-cyan-400 shrink-0" />
              <span className="hidden sm:inline">Guide</span>
            </button>
          )}

          <AccountMenuButton />

          {onShareLink && (
            <button
              type="button"
              data-testid="share-remix-btn"
              disabled={!canShare}
              onClick={onShareLink}
              className="inline-flex items-center justify-center gap-1.5 min-h-[38px] px-3 rounded-lg bg-amber-500 text-zinc-950 hover:bg-amber-400 disabled:opacity-40 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-amber-400"
            >
              <Share2 className="w-3.5 h-3.5 shrink-0" />
              <span className="hidden sm:inline">Share</span>
            </button>
          )}
        </div>
      </div>
    </header>
  );
}

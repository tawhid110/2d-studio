import { Compass, FolderKanban, Sparkles, Sliders } from 'lucide-react';

export type StudioTab = 'studio' | 'ai' | 'feed' | 'projects';

export interface MobileBottomNavProps {
  activeTab: StudioTab;
  onSelectTab: (tab: StudioTab) => void;
}

const TABS: readonly { id: StudioTab; label: string; icon: typeof Sliders }[] = [
  { id: 'studio', label: 'Studio', icon: Sliders },
  { id: 'ai', label: 'AI Create', icon: Sparkles },
  { id: 'feed', label: 'Remix', icon: Compass },
  { id: 'projects', label: 'Projects', icon: FolderKanban },
];

export function MobileBottomNav({ activeTab, onSelectTab }: MobileBottomNavProps) {
  return (
    <nav
      aria-label="Primary mobile navigation"
      className="md:hidden fixed bottom-0 left-0 right-0 z-40 border-t border-zinc-800 bg-zinc-950/95 backdrop-blur-md pb-[env(safe-area-inset-bottom)]"
    >
      <div className="grid grid-cols-4 items-center h-14 max-w-lg mx-auto">
        {TABS.map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              data-testid={`mobile-tab-${tab.id}`}
              aria-current={active ? 'page' : undefined}
              onClick={() => onSelectTab(tab.id)}
              className={`flex flex-col items-center justify-center min-h-[44px] h-full gap-0.5 transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-amber-400 ${
                active ? 'text-amber-400' : 'text-zinc-400 hover:text-zinc-100'
              }`}
            >
              <Icon className="w-5 h-5" />
              <span className="text-[11px] font-medium tracking-tight whitespace-nowrap">
                {tab.label}
              </span>
            </button>
          );
        })}
      </div>
    </nav>
  );
}

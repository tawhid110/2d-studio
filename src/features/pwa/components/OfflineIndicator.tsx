import { WifiOff } from 'lucide-react';

import { useOnlineStatus } from '../hooks/useOnlineStatus';

export function OfflineIndicator() {
  const isOnline = useOnlineStatus();

  if (isOnline) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      data-testid="offline-indicator"
      className="fixed bottom-3 left-3 z-40 inline-flex items-center gap-2 rounded-full border border-amber-500/40 bg-zinc-900/95 px-3 py-1.5 text-xs font-medium text-amber-200 shadow-lg backdrop-blur-sm"
    >
      <WifiOff className="w-3.5 h-3.5 text-amber-400 shrink-0" />
      <span>Offline Mode — Running 100% on-device</span>
    </div>
  );
}

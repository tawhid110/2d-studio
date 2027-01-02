import { Download, Share, X } from 'lucide-react';
import { useState } from 'react';

import { BRAND } from '../../../shared';
import { usePWAInstall } from '../hooks/usePWAInstall';

export function PWAInstallButton() {
  const { canInstall, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled || (!canInstall && !isIOS)) {
    return null;
  }

  const handleClick = () => {
    if (canInstall) {
      void install();
    } else if (isIOS) {
      setShowIOSGuide(true);
    }
  };

  return (
    <>
      <button
        type="button"
        data-testid="pwa-install-btn"
        onClick={handleClick}
        aria-label={`Install ${BRAND.name} app`}
        className="inline-flex items-center justify-center gap-1 min-h-[34px] px-2 sm:px-2.5 rounded-full bg-emerald-500/15 border border-emerald-500/40 text-xs font-medium text-emerald-300 hover:bg-emerald-500/25 hover:text-emerald-200 transition-colors cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-amber-400"
      >
        <Download className="w-3.5 h-3.5 shrink-0" />
        <span className="hidden sm:inline">Install</span>
      </button>

      {showIOSGuide && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="ios-pwa-install-title"
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/75 backdrop-blur-xs p-3"
          onClick={() => setShowIOSGuide(false)}
        >
          <div
            className="w-full max-w-sm rounded-2xl border border-zinc-800 bg-zinc-900 p-4 shadow-2xl text-zinc-100"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-2 mb-2">
              <h2
                id="ios-pwa-install-title"
                className="font-display text-sm font-semibold text-zinc-50"
              >
                Install {BRAND.name} on iOS
              </h2>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                aria-label="Close install instructions"
                className="inline-flex items-center justify-center w-8 h-8 rounded-lg text-zinc-400 hover:text-zinc-100 hover:bg-zinc-800 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-xs text-zinc-300 leading-relaxed mb-3">
              Install {BRAND.name} to your Home Screen for full-screen offline editing and MP4 export:
            </p>
            <ol className="space-y-2 text-xs text-zinc-200">
              <li className="flex items-center gap-2">
                <span className="inline-flex items-center justify-center w-5 h-5 rounded-full bg-zinc-800 text-amber-400 font-mono text-[11px] shrink-0">
                  1
                </span>
                <span>
                  Tap the <Share className="inline w-3.5 h-3.5 text-cyan-400 mx-0.5" />{' '}
                  <strong>Share</strong> button in Safari.
                </span>
              </li>
              <li className="flex items-center gap-2">
                <span className="inline-flex items-center justify-center w-5 h-5 rounded-full bg-zinc-800 text-amber-400 font-mono text-[11px] shrink-0">
                  2
                </span>
                <span>
                  Scroll down and tap <strong>Add to Home Screen</strong>.
                </span>
              </li>
              <li className="flex items-center gap-2">
                <span className="inline-flex items-center justify-center w-5 h-5 rounded-full bg-zinc-800 text-amber-400 font-mono text-[11px] shrink-0">
                  3
                </span>
                <span>
                  Tap <strong>Add</strong> to launch {BRAND.name} like a native app.
                </span>
              </li>
            </ol>
          </div>
        </div>
      )}
    </>
  );
}

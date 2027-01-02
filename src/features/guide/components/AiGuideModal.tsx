import { Check, Copy, Download, X } from 'lucide-react';
import { useState } from 'react';

import aiGuideMarkdown from '../../../docs/2d-forge-ai-guide.md?raw';
import { BRAND } from '../../../shared';

export interface AiGuideModalProps {
  open: boolean;
  onClose: () => void;
}

const GUIDE_FILENAME = BRAND.guideDownloadName;

export function AiGuideModal({ open, onClose }: AiGuideModalProps) {
  const [copied, setCopied] = useState(false);
  const [copyError, setCopyError] = useState<string | null>(null);

  if (!open) return null;

  const handleCopy = async () => {
    setCopyError(null);
    try {
      await navigator.clipboard.writeText(aiGuideMarkdown);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch (err) {
      console.warn('[guide:handleCopy] Clipboard write failed:', err);
      setCopyError('Clipboard blocked. Use Download or copy from the preview below.');
    }
  };

  const handleDownload = () => {
    try {
      const blob = new Blob([aiGuideMarkdown], { type: 'text/markdown;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = GUIDE_FILENAME;
      anchor.style.display = 'none';
      document.body.appendChild(anchor);
      anchor.click();
      document.body.removeChild(anchor);
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (err) {
      console.error('[guide:handleDownload] Failed to download guide:', err);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`${BRAND.name} AI Spec Guide`}
      className="fixed inset-0 z-40 flex items-end sm:items-center justify-center bg-black/70 backdrop-blur-xs p-0 sm:p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full sm:max-w-xl max-h-[85vh] flex flex-col rounded-t-2xl sm:rounded-2xl bg-zinc-900 border border-zinc-800 shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between gap-2 px-4 py-3 border-b border-zinc-800">
          <div>
            <h2 className="text-sm font-semibold text-zinc-100">{BRAND.name} AI Spec Guide</h2>
            <p className="text-xs text-zinc-400">
              Paste into any LLM to generate working {BRAND.name} DSL on the first try
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close AI guide"
            className="inline-flex items-center justify-center min-h-[36px] min-w-[36px] rounded-lg bg-zinc-800 text-zinc-300 hover:text-white hover:bg-zinc-700 transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 flex flex-col gap-3 overflow-hidden">
          <div className="grid grid-cols-2 gap-2 shrink-0">
            <button
              type="button"
              data-testid="copy-ai-guide-btn"
              onClick={() => void handleCopy()}
              className="inline-flex items-center justify-center gap-1.5 min-h-[42px] px-3 rounded-xl bg-amber-500 text-zinc-950 font-semibold text-xs sm:text-sm hover:bg-amber-400 transition-colors cursor-pointer"
            >
              {copied ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
              <span>{copied ? 'Copied Guide!' : 'Copy Guide'}</span>
            </button>

            <button
              type="button"
              data-testid="download-ai-guide-btn"
              onClick={handleDownload}
              className="inline-flex items-center justify-center gap-1.5 min-h-[42px] px-3 rounded-xl bg-zinc-800 border border-zinc-700 text-zinc-100 font-medium text-xs sm:text-sm hover:bg-zinc-700 transition-colors cursor-pointer"
            >
              <Download className="w-4 h-4 text-cyan-400" />
              <span className="truncate">Download .md</span>
            </button>
          </div>

          {copyError && (
            <p role="alert" className="text-xs text-rose-300">
              {copyError}
            </p>
          )}

          <pre className="flex-1 overflow-y-auto rounded-xl bg-zinc-950 border border-zinc-800 p-3 text-[11px] leading-relaxed font-mono text-zinc-300 whitespace-pre-wrap select-all">
            {aiGuideMarkdown}
          </pre>
        </div>
      </div>
    </div>
  );
}

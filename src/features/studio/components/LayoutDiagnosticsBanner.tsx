import { AlertTriangle, ChevronDown, ChevronUp, Copy } from 'lucide-react';
import { useState } from 'react';

import {
  DIAGNOSTIC_CODES,
  errorToDiagnostic,
  formatDiagnostic,
} from '../../../core/diagnostics';
import type { LayoutDiagnostic } from '../../../core/layoutChecker';
import { buildStudioErrorReport, type StudioInputFormat } from '../logic';

export interface LayoutDiagnosticsBannerProps {
  diagnostics: LayoutDiagnostic[];
  format: StudioInputFormat;
  source: string;
}

export function LayoutDiagnosticsBanner({
  diagnostics,
  format,
  source,
}: LayoutDiagnosticsBannerProps) {
  const [expanded, setExpanded] = useState(false);
  const [copyStatus, setCopyStatus] = useState<string | null>(null);

  if (diagnostics.length === 0) return null;

  const errorCount = diagnostics.filter((d) => d.severity === 'error').length;
  const label =
    errorCount > 0
      ? `${diagnostics.length} layout ${diagnostics.length === 1 ? 'issue' : 'issues'} (${errorCount} blocking)`
      : `${diagnostics.length} layout ${diagnostics.length === 1 ? 'warning' : 'warnings'}`;

  const handleCopyReport = async () => {
    const report = buildStudioErrorReport({
      format,
      source,
      layoutDiagnostics: diagnostics,
    });
    try {
      await navigator.clipboard.writeText(report);
      setCopyStatus('Copied');
    } catch (err) {
      const diag = errorToDiagnostic('LAYOUT', DIAGNOSTIC_CODES.LAYOUT_CLIPBOARD_WRITE_FAILED, err, {
        severity: 'warning',
        prefix: 'Copy failed',
      });
      console.warn(formatDiagnostic(diag));
      setCopyStatus(`[${diag.stage}:${diag.code}] Copy failed`);
    }
  };

  return (
    <section
      aria-label="Layout Diagnostics"
      className="rounded-xl bg-amber-950/30 border border-amber-800/50 overflow-hidden"
    >
      <div className="flex items-center justify-between gap-2 px-3 py-2">
        <button
          type="button"
          aria-expanded={expanded}
          onClick={() => setExpanded((prev) => !prev)}
          className="flex items-center gap-2 min-h-[38px] text-left min-w-0 flex-1 cursor-pointer focus-visible:outline-2 focus-visible:outline-amber-400 rounded-md"
        >
          <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0" />
          <span className="text-xs font-medium text-amber-200 truncate">
            {label}
          </span>
          {expanded ? (
            <ChevronUp className="w-3.5 h-3.5 text-amber-300/80 shrink-0" />
          ) : (
            <ChevronDown className="w-3.5 h-3.5 text-amber-300/80 shrink-0" />
          )}
        </button>

        <div className="flex items-center gap-2 shrink-0">
          {copyStatus && (
            <span role="status" className="text-xs text-emerald-400 font-medium">
              {copyStatus}
            </span>
          )}
          <button
            type="button"
            onClick={() => void handleCopyReport()}
            className="inline-flex items-center gap-1.5 min-h-[36px] px-2.5 rounded-lg bg-amber-500/20 border border-amber-500/40 text-amber-200 hover:bg-amber-500/30 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap"
          >
            <Copy className="w-3.5 h-3.5" />
            <span>Copy AI Fix Report</span>
          </button>
        </div>
      </div>

      {expanded && (
        <div className="border-t border-amber-900/40 px-3 py-2.5 flex flex-col gap-1.5 max-h-40 overflow-y-auto">
          {diagnostics.slice(0, 12).map((d, idx) => (
            <div
              key={`${d.sceneId}-${d.nodeId}-${d.code}-${idx}`}
              className={`font-mono text-xs leading-relaxed ${
                d.severity === 'error' ? 'text-rose-300' : 'text-amber-200/90'
              }`}
            >
              {d.message}
            </div>
          ))}
          {diagnostics.length > 12 && (
            <div className="text-xs text-amber-300/75">
              +{diagnostics.length - 12} more diagnostics
            </div>
          )}
        </div>
      )}
    </section>
  );
}

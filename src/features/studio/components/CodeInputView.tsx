import { ClipboardPaste, Copy, Play, Trash2 } from 'lucide-react';
import { useState } from 'react';

import {
  DIAGNOSTIC_CODES,
  errorToDiagnostic,
  formatDiagnostic,
} from '../../../core/diagnostics';
import type { ValidationError } from '../../../core/schema';
import type { DslError } from '../../../dsl';
import { buildStudioErrorReport, type StudioInputFormat } from '../logic';

export interface CodeInputViewProps {
  source: string;
  format: StudioInputFormat;
  parseError: string | null;
  dslErrors: DslError[];
  schemaErrors: ValidationError[];
  hasExistingPreview: boolean;
  onSourceChange: (nextSource: string) => void;
  onPasteText: (pasted: string) => void;
  onRenderPreview: () => void;
  onClear: () => void;
  onCancelToPreview?: () => void;
}

export function CodeInputView({
  source,
  format,
  parseError,
  dslErrors,
  schemaErrors,
  hasExistingPreview,
  onSourceChange,
  onPasteText,
  onRenderPreview,
  onClear,
  onCancelToPreview,
}: CodeInputViewProps) {
  const [clipboardMessage, setClipboardMessage] = useState<string | null>(null);
  const [copyStatus, setCopyStatus] = useState<string | null>(null);

  const errorCount = (parseError ? 1 : 0) + dslErrors.length + schemaErrors.length;

  const handleClipboardButton = async () => {
    setClipboardMessage(null);
    setCopyStatus(null);
    if (!navigator.clipboard?.readText) {
      setClipboardMessage('Clipboard paste not supported here — paste directly into the box.');
      return;
    }
    try {
      const text = await navigator.clipboard.readText();
      if (!text.trim()) {
        setClipboardMessage('Clipboard is empty.');
        return;
      }
      onPasteText(text);
    } catch (err) {
      const diag = errorToDiagnostic('PARSE', DIAGNOSTIC_CODES.PARSE_CLIPBOARD_READ_FAILED, err, {
        severity: 'warning',
        prefix: 'Clipboard paste blocked — tap inside the box and paste',
      });
      console.warn(formatDiagnostic(diag));
      setClipboardMessage(formatDiagnostic(diag));
    }
  };

  const handleCopyErrors = async () => {
    const report = buildStudioErrorReport({
      format,
      source,
      parseError,
      dslErrors,
      schemaErrors,
    });
    try {
      await navigator.clipboard.writeText(report);
      setCopyStatus('Copied');
    } catch (err) {
      const diag = errorToDiagnostic('PARSE', DIAGNOSTIC_CODES.PARSE_CLIPBOARD_WRITE_FAILED, err, {
        severity: 'warning',
        prefix: 'Copy failed',
      });
      console.warn(formatDiagnostic(diag));
      setCopyStatus(`[${diag.stage}:${diag.code}] Copy failed`);
    }
  };

  return (
    <section
      aria-label="Script Input"
      className="flex flex-col gap-3 w-full"
    >
      {hasExistingPreview && onCancelToPreview && (
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs text-zinc-400">
            Edit or paste a new JSON / DSL script
          </span>
          <button
            type="button"
            onClick={onCancelToPreview}
            className="min-h-[36px] px-3 rounded-lg bg-zinc-900 border border-zinc-800 text-zinc-200 hover:bg-zinc-800 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap"
          >
            Back to Preview
          </button>
        </div>
      )}

      {/* Full-Width Code Paste Box */}
      <div className="flex flex-col gap-2">
        <label htmlFor="studio-code-input" className="sr-only">
          2D Forge script (JSON or DSL)
        </label>
        <textarea
          id="studio-code-input"
          spellCheck={false}
          autoCapitalize="off"
          autoCorrect="off"
          rows={13}
          value={source}
          placeholder="Paste your 2D Forge script (JSON / DSL) here..."
          onChange={(e) => {
            setClipboardMessage(null);
            setCopyStatus(null);
            onSourceChange(e.target.value);
          }}
          onPaste={(e) => {
            const pasted = e.clipboardData?.getData('text');
            if (pasted && pasted.trim().length > 0) {
              // If replacing empty or full-selected box, auto-detect & render cleanly
              const el = e.currentTarget;
              const replacesAll =
                el.selectionStart === 0 && el.selectionEnd === source.length;
              if (source.trim().length === 0 || replacesAll) {
                e.preventDefault();
                setClipboardMessage(null);
                setCopyStatus(null);
                onPasteText(pasted);
              }
            }
          }}
          className="w-full min-h-[260px] rounded-xl bg-zinc-900/90 border border-zinc-800 p-3.5 font-mono text-xs sm:text-sm leading-relaxed text-zinc-100 placeholder:text-zinc-500 focus:border-amber-500/70 focus:outline-none resize-y"
        />

        {clipboardMessage && (
          <p role="status" className="text-xs text-amber-300 px-1">
            {clipboardMessage}
          </p>
        )}
      </div>

      {/* Action Row: Paste, Clear, Render Preview */}
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={() => void handleClipboardButton()}
          className="inline-flex items-center justify-center gap-1.5 min-h-[44px] px-3.5 rounded-xl bg-zinc-900 border border-zinc-800 text-zinc-200 hover:bg-zinc-800 text-xs sm:text-sm font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-amber-400"
        >
          <ClipboardPaste className="w-4 h-4 text-zinc-400" />
          <span>Paste</span>
        </button>

        <button
          type="button"
          onClick={() => {
            setClipboardMessage(null);
            setCopyStatus(null);
            onClear();
          }}
          disabled={source.length === 0 && errorCount === 0}
          className="inline-flex items-center justify-center gap-1.5 min-h-[44px] px-3.5 rounded-xl bg-zinc-900 border border-zinc-800 text-zinc-300 hover:bg-zinc-800 disabled:opacity-40 text-xs sm:text-sm font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-amber-400"
        >
          <Trash2 className="w-4 h-4 text-zinc-400" />
          <span>Clear</span>
        </button>

        <button
          type="button"
          onClick={onRenderPreview}
          disabled={source.trim().length === 0}
          className="flex-1 inline-flex items-center justify-center gap-2 min-h-[44px] px-4 rounded-xl bg-amber-500 text-zinc-950 hover:bg-amber-400 disabled:opacity-40 active:scale-[0.99] text-sm font-semibold transition-all cursor-pointer whitespace-nowrap focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-400"
        >
          <Play className="w-4 h-4 fill-current" />
          <span>Render Preview</span>
        </button>
      </div>

      {/* Error / Validation Panel (only shown when errors exist) */}
      {errorCount > 0 && (
        <div
          role="alert"
          className="flex flex-col gap-2.5 rounded-xl bg-rose-950/55 border border-rose-800/70 p-3.5"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-semibold text-rose-200 font-mono">
              {errorCount} validation {errorCount === 1 ? 'error' : 'errors'} ({format.toUpperCase()})
            </span>
            <div className="flex items-center gap-2">
              {copyStatus && (
                <span role="status" className="text-xs text-emerald-400 font-medium">
                  {copyStatus}
                </span>
              )}
              <button
                type="button"
                onClick={() => void handleCopyErrors()}
                className="inline-flex items-center gap-1.5 min-h-[36px] px-3 rounded-lg bg-amber-500 text-zinc-950 hover:bg-amber-400 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap"
              >
                <Copy className="w-3.5 h-3.5" />
                <span>Copy Errors for AI</span>
              </button>
            </div>
          </div>

          <div className="flex flex-col gap-1.5 font-mono text-xs text-rose-200 max-h-48 overflow-y-auto">
            {parseError && (
              <div className="leading-relaxed">
                <span className="text-rose-400 font-semibold">Parse Error:</span> {parseError}
              </div>
            )}
            {dslErrors.slice(0, 10).map((err, i) => (
              <div key={`${err.line}-${err.code}-${i}`} className="leading-relaxed">
                <span className="text-amber-300 font-semibold">Line {err.line}</span>{' '}
                <span className="text-rose-400">[{err.code}]</span>: {err.message}
                {err.hint && <div className="text-rose-300/90 pl-2">Hint: {err.hint}</div>}
              </div>
            ))}
            {dslErrors.length > 10 && (
              <div className="text-rose-300">+{dslErrors.length - 10} more DSL errors</div>
            )}
            {schemaErrors.slice(0, 10).map((err, i) => (
              <div key={`${err.path}-${i}`} className="leading-relaxed">
                <span className="text-rose-400">{err.path}:</span> {err.message}
              </div>
            ))}
            {schemaErrors.length > 10 && (
              <div className="text-rose-300">+{schemaErrors.length - 10} more schema errors</div>
            )}
          </div>
        </div>
      )}
    </section>
  );
}

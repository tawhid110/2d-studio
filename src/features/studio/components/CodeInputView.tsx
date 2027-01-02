import { ClipboardPaste, Copy, Play, Sparkles, Trash2 } from 'lucide-react';
import { useMemo, useRef, useState } from 'react';

import {
  DIAGNOSTIC_CODES,
  errorToDiagnostic,
  formatDiagnostic,
} from '../../../core/diagnostics';
import type { ValidationError } from '../../../core/schema';
import type { DslError } from '../../../dsl';
import { BRAND } from '../../../shared';
import { insertDslSnippet } from '../dslEditorOps';
import {
  buildStudioErrorReport,
  detectInputFormat,
  type StudioInputFormat,
} from '../logic';
import {
  mapScriptLineToScene,
  splitDslIntoScenes,
  updateSceneBodyInDsl,
  type DslSceneMetaPatch,
} from '../sceneEditorOps';
import { MobileSnippetBar } from './MobileSnippetBar';
import { SceneControlsStrip } from './SceneControlsStrip';
import { SceneTabsBar, type CodeEditorMode } from './SceneTabsBar';

export interface CodeInputViewProps {
  source: string;
  format: StudioInputFormat;
  activeSceneIndex: number;
  editorMode: CodeEditorMode;
  parseError: string | null;
  dslErrors: DslError[];
  schemaErrors: ValidationError[];
  onSourceChange: (nextSource: string) => void;
  onPasteText: (pasted: string) => void;
  onSelectScene: (sceneIndex: number) => void;
  onAddScene: () => void;
  onToggleEditorMode: () => void;
  onUpdateSceneMeta: (sceneIndex: number, patch: DslSceneMetaPatch) => void;
  onDuplicateScene: (sceneIndex: number) => void;
  onReorderScene: (fromIndex: number, toIndex: number) => void;
  onDeleteScene: (sceneIndex: number) => void;
  onRenderPreview: () => void;
  onClear: () => void;
  onAiFixErrors?: () => void;
  aiFixing?: boolean;
}

function looksLikeFullScript(text: string): boolean {
  const trimmed = text.trim();
  if (!trimmed) return false;
  if (trimmed.startsWith('{') || trimmed.startsWith('[')) return true;
  return /^(?:```[a-z]*\s*\n)?\s*(?:VIDEO|SCENE)\b/im.test(trimmed);
}

function dedentSnippet(snippet: string): string {
  return snippet
    .split('\n')
    .map((line) => (line.startsWith('  ') ? line.slice(2) : line))
    .join('\n');
}

export function CodeInputView({
  source,
  format,
  activeSceneIndex,
  editorMode,
  parseError,
  dslErrors,
  schemaErrors,
  onSourceChange,
  onPasteText,
  onSelectScene,
  onAddScene,
  onToggleEditorMode,
  onUpdateSceneMeta,
  onDuplicateScene,
  onReorderScene,
  onDeleteScene,
  onRenderPreview,
  onClear,
  onAiFixErrors,
  aiFixing = false,
}: CodeInputViewProps) {
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const [clipboardMessage, setClipboardMessage] = useState<string | null>(null);
  const [copyStatus, setCopyStatus] = useState<string | null>(null);

  const detectedFormat = source.trim() ? detectInputFormat(source) : format;
  const isDsl = detectedFormat === 'dsl';
  const effectiveMode: CodeEditorMode = isDsl ? editorMode : 'full';

  const sceneModel = useMemo(
    () => (isDsl ? splitDslIntoScenes(source) : null),
    [isDsl, source],
  );

  const safeSceneIndex = sceneModel
    ? Math.max(0, Math.min(activeSceneIndex, sceneModel.scenes.length - 1))
    : 0;
  const activeScene = sceneModel?.scenes[safeSceneIndex] ?? null;

  const editorValue =
    effectiveMode === 'scenes' && activeScene ? activeScene.body : source;

  const errorCount = (parseError ? 1 : 0) + dslErrors.length + schemaErrors.length;

  const applyEditorText = (nextText: string) => {
    setClipboardMessage(null);
    setCopyStatus(null);
    if (effectiveMode === 'scenes' && activeScene) {
      onSourceChange(updateSceneBodyInDsl(source, safeSceneIndex, nextText));
      return;
    }
    onSourceChange(nextText);
  };

  const handleInsertSnippet = (snippet: string, isBlock: boolean) => {
    if (effectiveMode === 'scenes' && /^\s*SCENE\b/i.test(snippet)) {
      onAddScene();
      return;
    }
    const el = textareaRef.current;
    const start = el ? el.selectionStart : editorValue.length;
    const end = el ? el.selectionEnd : editorValue.length;
    const prepared = effectiveMode === 'scenes' ? dedentSnippet(snippet) : snippet;
    const { nextSource, nextCursor } = insertDslSnippet(
      editorValue,
      start,
      end,
      prepared,
      isBlock,
    );
    applyEditorText(nextSource);
    requestAnimationFrame(() => {
      if (textareaRef.current) {
        textareaRef.current.focus();
        textareaRef.current.setSelectionRange(nextCursor, nextCursor);
      }
    });
  };

  const selectLineInTextarea = (text: string, oneBasedLine: number) => {
    requestAnimationFrame(() => {
      const el = textareaRef.current;
      if (!el) return;
      const lines = text.replace(/\r\n?/g, '\n').split('\n');
      const targetIdx = Math.max(0, Math.min(lines.length - 1, oneBasedLine - 1));
      let offset = 0;
      for (let i = 0; i < targetIdx; i++) {
        offset += lines[i].length + 1;
      }
      const lineEnd = offset + lines[targetIdx].length;
      el.focus();
      el.setSelectionRange(offset, lineEnd);
    });
  };

  const handleJumpToLine = (lineNumber: number) => {
    if (!isDsl || effectiveMode === 'full') {
      selectLineInTextarea(source, lineNumber);
      return;
    }
    const target = mapScriptLineToScene(source, lineNumber);
    if (target.mode === 'full') {
      onToggleEditorMode();
      selectLineInTextarea(source, lineNumber);
      return;
    }
    onSelectScene(target.sceneIndex);
    const targetScene = sceneModel?.scenes[target.sceneIndex];
    selectLineInTextarea(targetScene?.body ?? editorValue, target.localLine);
  };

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
      if (effectiveMode === 'scenes' && activeScene && !looksLikeFullScript(text)) {
        const nextBody = activeScene.body.trim()
          ? `${activeScene.body.trimEnd()}\n${text.trim()}`
          : text.trim();
        applyEditorText(nextBody);
        return;
      }
      onPasteText(text);
    } catch (err) {
      const diag = errorToDiagnostic('PARSE', DIAGNOSTIC_CODES.PARSE_CLIPBOARD_READ_FAILED, err, {
        severity: 'warning',
        prefix: 'Clipboard paste blocked — tap inside the box and paste',
      });
      console.warn('[studio:handleClipboardButton]', formatDiagnostic(diag));
      setClipboardMessage(formatDiagnostic(diag));
    }
  };

  const handleCopyErrors = async () => {
    const report = buildStudioErrorReport({
      format: detectedFormat,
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
      console.warn('[studio:handleCopyErrors]', formatDiagnostic(diag));
      setCopyStatus(`[${diag.stage}:${diag.code}] Copy failed`);
    }
  };

  return (
    <section aria-label="Script Input" className="flex flex-col gap-2.5 w-full">
      {/* Dynamic Scene Tabs (S1, S2, +, Full Code) */}
      <SceneTabsBar
        scenes={sceneModel?.scenes ?? []}
        totalDuration={sceneModel?.totalDuration ?? 0}
        activeSceneIndex={safeSceneIndex}
        editorMode={effectiveMode}
        isDsl={isDsl}
        onSelectScene={onSelectScene}
        onAddScene={onAddScene}
        onToggleFullCode={onToggleEditorMode}
      />

      {/* Per-Scene Dynamic Controls (Length, Transition, Backdrop, Theme, Actions) */}
      {effectiveMode === 'scenes' && activeScene && sceneModel && (
        <SceneControlsStrip
          scene={activeScene}
          sceneCount={sceneModel.scenes.length}
          onUpdateMeta={(patch) => onUpdateSceneMeta(safeSceneIndex, patch)}
          onMoveLeft={() => onReorderScene(safeSceneIndex, safeSceneIndex - 1)}
          onMoveRight={() => onReorderScene(safeSceneIndex, safeSceneIndex + 1)}
          onDuplicate={() => onDuplicateScene(safeSceneIndex)}
          onDelete={() => onDeleteScene(safeSceneIndex)}
        />
      )}

      {/* Touch Quick-Insert Snippet Bar */}
      {isDsl && <MobileSnippetBar onInsert={handleInsertSnippet} />}

      {/* Focused Scene or Full-Script Code Textarea */}
      <div className="flex flex-col gap-1.5">
        <label htmlFor="studio-code-input" className="sr-only">
          {effectiveMode === 'scenes' && activeScene
            ? `Scene S${activeScene.index + 1} DSL code`
            : `${BRAND.name} full script (DSL or JSON)`}
        </label>
        <textarea
          ref={textareaRef}
          id="studio-code-input"
          spellCheck={false}
          autoCapitalize="off"
          autoCorrect="off"
          rows={12}
          value={editorValue}
          placeholder={
            effectiveMode === 'scenes' && activeScene
              ? `Write layers for S${activeScene.index + 1} (e.g. TEXT "Hello" x=0.5 y=0.5 enter=pop) or paste a full script...`
              : `Paste or write your ${BRAND.name} DSL / JSON script here...`
          }
          onChange={(e) => applyEditorText(e.target.value)}
          onPaste={(e) => {
            const pasted = e.clipboardData?.getData('text');
            if (!pasted || pasted.trim().length === 0) return;
            const el = e.currentTarget;
            const replacesAll =
              el.selectionStart === 0 && el.selectionEnd === editorValue.length;
            const isFullDoc = looksLikeFullScript(pasted);

            if (effectiveMode === 'full') {
              if (source.trim().length === 0 || replacesAll) {
                e.preventDefault();
                setClipboardMessage(null);
                setCopyStatus(null);
                onPasteText(pasted);
              }
              return;
            }

            if (isFullDoc && (editorValue.trim().length === 0 || replacesAll)) {
              e.preventDefault();
              setClipboardMessage(null);
              setCopyStatus(null);
              onPasteText(pasted);
            }
          }}
          className="w-full min-h-[220px] lg:min-h-[300px] rounded-xl bg-zinc-900/90 border border-zinc-800 p-3.5 font-mono text-xs sm:text-sm leading-relaxed text-zinc-100 placeholder:text-zinc-500 focus:border-amber-500/70 focus:outline-none resize-y"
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

      {/* Error / Validation Panel */}
      {errorCount > 0 && (
        <div
          role="alert"
          className="flex flex-col gap-2.5 rounded-xl bg-rose-950/55 border border-rose-800/70 p-3.5"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-semibold text-rose-200 font-mono">
              {errorCount} validation {errorCount === 1 ? 'error' : 'errors'} ({detectedFormat.toUpperCase()})
            </span>
            <div className="flex items-center gap-2">
              {copyStatus && (
                <span role="status" className="text-xs text-emerald-400 font-medium">
                  {copyStatus}
                </span>
              )}
              {onAiFixErrors && (
                <button
                  type="button"
                  disabled={aiFixing}
                  onClick={onAiFixErrors}
                  className="inline-flex items-center gap-1.5 min-h-[36px] px-3 rounded-lg bg-amber-500 text-zinc-950 hover:bg-amber-400 disabled:opacity-50 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>{aiFixing ? 'Fixing…' : 'AI Fix'}</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => void handleCopyErrors()}
                className="inline-flex items-center gap-1.5 min-h-[36px] px-3 rounded-lg bg-zinc-900 border border-zinc-700 text-zinc-200 hover:bg-zinc-800 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap"
              >
                <Copy className="w-3.5 h-3.5" />
                <span>Copy Errors</span>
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
                <button
                  type="button"
                  onClick={() => handleJumpToLine(err.line)}
                  className="underline text-amber-300 hover:text-amber-200 font-semibold cursor-pointer mr-1"
                >
                  Line {err.line}
                </button>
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

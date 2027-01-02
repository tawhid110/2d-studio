import { Clock, Loader2, Sparkles, Wand2 } from 'lucide-react';
import { useEffect, useState } from 'react';

import type { AspectPreset } from '../../../core/schema';
import { useCloudAuth } from '../../cloud';
import { AiApiError, fetchAiQuota, type AiQuotaInfo } from '../api';
import { generateAndHealDsl, repairDslWithAi } from '../logic';
import { AiSignInGate } from './AiSignInGate';

export interface AiCopilotViewProps {
  aspect: AspectPreset;
  currentDsl: string;
  hasActiveDoc: boolean;
  onAspectChange: (aspect: AspectPreset) => void;
  onApplyGeneratedDsl: (dsl: string, statusNote: string) => void;
}

const PROMPT_IDEAS: readonly { label: string; prompt: string }[] = [
  {
    label: 'DNS Explainer Hook',
    prompt: 'Create a 5-second vertical kinetic explainer on how DNS resolves a domain name in 3 steps, with bold icons, a bass drop at scene 2, and clean dark slate styling.',
  },
  {
    label: 'App Launch Reel',
    prompt: 'Make a 4-second launch teaser for a mobile code-to-animation studio with a rocket icon, pop-in headlines, a 2.5D spinning octahedron, and punchy SFX.',
  },
  {
    label: 'Before vs After Benchmark',
    prompt: 'Build a 4-second data comparison reel contrasting Legacy 30fps vs New 60fps Engine using a split compare card, animated counter, and crisp paper editorial theme.',
  },
];

const QUICK_REMIX_CHIPS: readonly { label: string; instruction: string }[] = [
  { label: 'Make it snappier', instruction: 'Tighten pacing, add enter=pop shorthands, and add energetic pop/accent SFX cues.' },
  { label: 'Add camera punch + SFX', instruction: 'Add subtle CAMERA zoom punch, camera shake on the drop, and synchronized riser/bass_drop SFX.' },
  { label: 'Switch to 9:16 mobile', instruction: 'Reflow the layout cleanly for 9:16 vertical 1080x1920 mobile viewing with centered safe zones.' },
  { label: 'Add kinetic captions', instruction: 'Add punchy 2-word timed kinetic highlight captions near y=0.78 synchronized across the scenes.' },
];

export function AiCopilotView({
  aspect,
  currentDsl,
  hasActiveDoc,
  onAspectChange,
  onApplyGeneratedDsl,
}: AiCopilotViewProps) {
  const { user, authReady, signingIn, authError, signInWithGoogle } = useCloudAuth();
  const [prompt, setPrompt] = useState('');
  const [mode, setMode] = useState<'create' | 'remix'>(hasActiveDoc ? 'remix' : 'create');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [quota, setQuota] = useState<AiQuotaInfo | null>(null);
  const [cooldownSec, setCooldownSec] = useState(0);

  useEffect(() => {
    if (!authReady || !user) {
      setQuota(null);
      setCooldownSec(0);
      return;
    }
    let active = true;
    void fetchAiQuota()
      .then((info) => {
        if (!active) return;
        setQuota(info);
        setCooldownSec(info.cooldownRemainingSec);
      })
      .catch((err) => {
        console.warn('[copilot:AiCopilotView:fetchAiQuota]', err);
      });
    return () => {
      active = false;
    };
  }, [authReady, user]);

  useEffect(() => {
    if (cooldownSec <= 0) return;
    const timer = window.setInterval(() => {
      setCooldownSec((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [cooldownSec]);

  const applyQuotaUpdate = (next?: AiQuotaInfo, retryAfterSec?: number) => {
    if (next) {
      setQuota(next);
      setCooldownSec(next.cooldownRemainingSec);
    } else if (typeof retryAfterSec === 'number' && retryAfterSec > 0) {
      setCooldownSec(retryAfterSec);
    }
  };

  const dailyExhausted =
    quota !== null && (quota.remainingToday <= 0 || quota.globalRemainingToday <= 0);
  const actionBlocked = busy || cooldownSec > 0 || dailyExhausted;

  const runPrompt = async (text: string, useExisting: boolean) => {
    const trimmed = text.trim();
    if (!trimmed || actionBlocked || !user) return;
    setBusy(true);
    setError(null);
    setNote(null);
    try {
      const outcome = await generateAndHealDsl({
        prompt: trimmed,
        aspect,
        currentDsl: useExisting ? currentDsl : undefined,
      });
      applyQuotaUpdate(outcome.quota);
      setNote(outcome.statusNote);
      onApplyGeneratedDsl(outcome.dsl, outcome.statusNote);
    } catch (err) {
      console.error('[copilot:runPrompt]', err);
      if (err instanceof AiApiError) {
        applyQuotaUpdate(err.quota, err.retryAfterSec);
      }
      setError(err instanceof Error ? err.message : 'AI generation failed.');
    } finally {
      setBusy(false);
    }
  };

  const runAutoFix = async () => {
    if (!currentDsl.trim() || actionBlocked || !user) return;
    setBusy(true);
    setError(null);
    setNote(null);
    try {
      const outcome = await repairDslWithAi(currentDsl);
      applyQuotaUpdate(outcome.quota);
      setNote(outcome.statusNote);
      onApplyGeneratedDsl(outcome.dsl, outcome.statusNote);
    } catch (err) {
      console.error('[copilot:runAutoFix]', err);
      if (err instanceof AiApiError) {
        applyQuotaUpdate(err.quota, err.retryAfterSec);
      }
      setError(err instanceof Error ? err.message : 'Auto-fix failed.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <section aria-label="AI Prompt to DSL" className="max-w-2xl mx-auto w-full flex flex-col gap-4">
      <div className="flex flex-col gap-1">
        <h2 className="font-display text-lg font-semibold text-zinc-50">
          Prompt to Animation
        </h2>
        <p className="text-sm text-zinc-400">
          Describe a motion graphic or remix your active script. Generated DSL is verified before loading into Studio.
        </p>
      </div>

      {!authReady ? (
        <div className="rounded-2xl bg-zinc-900/60 border border-zinc-800 p-8 text-center text-xs text-zinc-400">
          Checking account status…
        </div>
      ) : !user ? (
        <AiSignInGate
          signingIn={signingIn}
          authError={authError}
          onSignIn={() => void signInWithGoogle()}
        />
      ) : (
        <>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div role="group" aria-label="Generation mode" className="flex items-center gap-1 p-1 rounded-xl bg-zinc-900 border border-zinc-800">
              <button
                type="button"
                onClick={() => setMode('create')}
                className={`min-h-[38px] px-3 rounded-lg text-xs font-medium cursor-pointer transition-colors ${
                  mode === 'create' ? 'bg-zinc-800 text-zinc-50' : 'text-zinc-400 hover:text-zinc-100'
                }`}
              >
                New Script
              </button>
              <button
                type="button"
                disabled={!currentDsl.trim()}
                onClick={() => setMode('remix')}
                className={`min-h-[38px] px-3 rounded-lg text-xs font-medium cursor-pointer transition-colors disabled:opacity-40 ${
                  mode === 'remix' ? 'bg-zinc-800 text-zinc-50' : 'text-zinc-400 hover:text-zinc-100'
                }`}
              >
                Remix Current
              </button>
            </div>

            <div role="group" aria-label="Target aspect ratio" className="flex items-center gap-1 p-1 rounded-xl bg-zinc-900 border border-zinc-800">
              {(['9:16', '16:9'] as const).map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => onAspectChange(preset)}
                  className={`min-h-[38px] px-3 rounded-lg text-xs font-mono font-medium cursor-pointer transition-colors ${
                    aspect === preset ? 'bg-amber-500 text-zinc-950 font-semibold' : 'text-zinc-400 hover:text-zinc-100'
                  }`}
                >
                  {preset}
                </button>
              ))}
            </div>
          </div>

          <div className="flex flex-col gap-3 rounded-2xl bg-zinc-900/80 border border-zinc-800 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label htmlFor="ai-prompt-input" className="text-xs font-medium text-zinc-300">
                {mode === 'remix' ? 'What should change in your current animation?' : 'Describe your animation'}
              </label>
              {quota && (
                <span
                  data-testid="ai-quota-label"
                  className={`text-xs font-mono tabular-nums ${
                    dailyExhausted ? 'text-rose-300' : 'text-zinc-400'
                  }`}
                >
                  {quota.globalRemainingToday <= 0
                    ? 'Daily studio quota reached · resets UTC midnight'
                    : `${quota.remainingToday} / ${quota.dailyLimit} left today`}
                </span>
              )}
            </div>

            <textarea
              id="ai-prompt-input"
              rows={4}
              maxLength={1000}
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              placeholder={
                mode === 'remix'
                  ? 'e.g., Make scene 2 punchier with a bass drop and bigger headline...'
                  : 'e.g., 5-second vertical neon hook explaining how HTTPS works with a lock icon and bass drop...'
              }
              className="w-full rounded-xl bg-zinc-950 border border-zinc-800 p-3 text-sm text-zinc-100 placeholder:text-zinc-500 focus:border-amber-500 focus:outline-none resize-y"
            />

            <div className="flex items-center gap-2">
              <button
                type="button"
                data-testid="ai-generate-btn"
                disabled={actionBlocked || !prompt.trim()}
                onClick={() => void runPrompt(prompt, mode === 'remix')}
                className="flex-1 inline-flex items-center justify-center gap-2 min-h-[46px] px-4 rounded-xl bg-amber-500 text-zinc-950 hover:bg-amber-400 disabled:opacity-40 font-semibold text-sm transition-all cursor-pointer"
              >
                {busy ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : cooldownSec > 0 ? (
                  <Clock className="w-4 h-4" />
                ) : (
                  <Sparkles className="w-4 h-4" />
                )}
                <span>
                  {busy
                    ? 'Generating…'
                    : cooldownSec > 0
                      ? `Ready in ${cooldownSec}s`
                      : dailyExhausted
                        ? 'Daily Limit Reached'
                        : mode === 'remix'
                          ? 'Remix Animation'
                          : 'Generate Animation'}
                </span>
              </button>

              {currentDsl.trim() && (
                <button
                  type="button"
                  disabled={actionBlocked}
                  onClick={() => void runAutoFix()}
                  className="inline-flex items-center justify-center gap-1.5 min-h-[46px] px-3.5 rounded-xl bg-zinc-800 border border-zinc-700 text-zinc-100 hover:bg-zinc-700 disabled:opacity-40 text-xs font-medium cursor-pointer whitespace-nowrap"
                >
                  <Wand2 className="w-4 h-4 text-amber-400" />
                  <span>Auto-Fix</span>
                </button>
              )}
            </div>

            {note && (
              <p role="status" className="text-xs text-emerald-400">
                {note}
              </p>
            )}
            {error && (
              <div role="alert" className="rounded-lg bg-rose-950/60 border border-rose-800/70 p-3 text-xs text-rose-200">
                {error}
              </div>
            )}
          </div>

          {currentDsl.trim() && (
            <div className="flex flex-col gap-2">
              <h3 className="text-xs font-medium text-zinc-400">One-Tap Remix</h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {QUICK_REMIX_CHIPS.map((chip) => (
                  <button
                    key={chip.label}
                    type="button"
                    disabled={actionBlocked}
                    onClick={() => {
                      setMode('remix');
                      setPrompt(chip.instruction);
                      void runPrompt(chip.instruction, true);
                    }}
                    className="text-left min-h-[44px] px-3.5 py-2.5 rounded-xl bg-zinc-900 border border-zinc-800 hover:border-amber-500/50 hover:bg-zinc-800/80 text-xs font-medium text-zinc-200 transition-colors cursor-pointer disabled:opacity-40"
                  >
                    {chip.label}
                  </button>
                ))}
              </div>
            </div>
          )}

          <div className="flex flex-col gap-2">
            <h3 className="text-xs font-medium text-zinc-400">Try a Starter Prompt</h3>
            <div className="flex flex-col gap-2">
              {PROMPT_IDEAS.map((idea) => (
                <button
                  key={idea.label}
                  type="button"
                  disabled={busy}
                  onClick={() => {
                    setMode('create');
                    setPrompt(idea.prompt);
                  }}
                  className="flex flex-col gap-0.5 text-left p-3.5 rounded-xl bg-zinc-900/70 border border-zinc-800 hover:border-zinc-700 hover:bg-zinc-900 transition-colors cursor-pointer disabled:opacity-40"
                >
                  <span className="text-sm font-medium text-zinc-100">{idea.label}</span>
                  <span className="text-xs text-zinc-400 line-clamp-2">{idea.prompt}</span>
                </button>
              ))}
            </div>
          </div>
        </>
      )}
    </section>
  );
}

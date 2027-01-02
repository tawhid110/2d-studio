import { Lock, LogIn, Sparkles } from 'lucide-react';

export interface AiSignInGateProps {
  signingIn: boolean;
  authError: string | null;
  onSignIn: () => void;
}

export function AiSignInGate({ signingIn, authError, onSignIn }: AiSignInGateProps) {
  return (
    <div
      data-testid="ai-signin-gate"
      className="rounded-2xl bg-zinc-900/80 border border-zinc-800 p-6 sm:p-8 flex flex-col items-center text-center gap-4"
    >
      <div className="w-12 h-12 rounded-2xl bg-amber-500/15 border border-amber-500/30 flex items-center justify-center">
        <Lock className="w-5 h-5 text-amber-400" />
      </div>

      <div className="flex flex-col gap-1.5 max-w-md">
        <h3 className="font-display text-base font-semibold text-zinc-50">
          Sign in to use AI Create
        </h3>
        <p className="text-sm text-zinc-400 leading-relaxed">
          AI prompt generation and Auto-Fix are available for signed-in Google accounts only, with a daily allowance to keep the studio fast and free to use.
        </p>
      </div>

      <button
        type="button"
        data-testid="ai-gate-signin-btn"
        disabled={signingIn}
        onClick={onSignIn}
        className="inline-flex items-center justify-center gap-2 min-h-[46px] px-5 rounded-xl bg-amber-500 text-zinc-950 hover:bg-amber-400 disabled:opacity-50 font-semibold text-sm transition-colors cursor-pointer"
      >
        <LogIn className="w-4 h-4" />
        <span>{signingIn ? 'Signing in…' : 'Sign in with Google'}</span>
      </button>

      <div className="flex items-center gap-2 text-xs text-zinc-500">
        <Sparkles className="w-3.5 h-3.5 text-amber-400/80" />
        <span>10 daily AI generations per account · Free offline editing always open</span>
      </div>

      {authError && (
        <div role="alert" className="w-full max-w-md rounded-lg bg-rose-950/60 border border-rose-800/70 p-3 text-xs text-rose-200">
          {authError}
        </div>
      )}
    </div>
  );
}

import { LogIn, LogOut } from 'lucide-react';

import { useCloudAuth } from '../CloudAuthProvider';

export function AccountMenuButton() {
  const { user, authReady, signingIn, signInWithGoogle, signOutUser } = useCloudAuth();

  if (!authReady) {
    return (
      <div
        aria-hidden="true"
        className="min-h-[38px] w-20 rounded-xl bg-zinc-900 border border-zinc-800 animate-pulse"
      />
    );
  }

  if (!user) {
    return (
      <button
        type="button"
        data-testid="google-signin-btn"
        disabled={signingIn}
        onClick={() => void signInWithGoogle()}
        className="inline-flex items-center gap-1.5 min-h-[38px] px-3 rounded-xl bg-zinc-900 border border-zinc-700 text-zinc-100 hover:border-amber-500/60 hover:text-amber-300 disabled:opacity-50 text-xs font-medium cursor-pointer transition-colors whitespace-nowrap"
      >
        <LogIn className="w-3.5 h-3.5 text-amber-400" />
        <span>{signingIn ? 'Signing in…' : 'Sign in'}</span>
      </button>
    );
  }

  const initial = user.displayName.charAt(0).toUpperCase() || 'C';

  return (
    <div className="inline-flex items-center gap-1.5 pl-1.5 pr-1 py-1 rounded-xl bg-zinc-900 border border-zinc-800">
      {user.photoURL ? (
        <img
          src={user.photoURL}
          alt={user.displayName}
          referrerPolicy="no-referrer"
          className="w-6 h-6 rounded-lg object-cover"
        />
      ) : (
        <span className="w-6 h-6 rounded-lg bg-amber-500/20 text-amber-300 text-xs font-bold inline-flex items-center justify-center">
          {initial}
        </span>
      )}
      <span className="hidden xl:inline text-xs text-zinc-200 max-w-[96px] truncate">
        {user.displayName}
      </span>
      <button
        type="button"
        data-testid="google-signout-btn"
        aria-label="Sign out"
        title="Sign out"
        onClick={() => void signOutUser()}
        className="inline-flex items-center justify-center w-7 h-7 rounded-lg text-zinc-400 hover:text-zinc-100 hover:bg-zinc-800 cursor-pointer"
      >
        <LogOut className="w-3.5 h-3.5" />
      </button>
    </div>
  );
}

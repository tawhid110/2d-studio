import { onAuthStateChanged, signInWithPopup, signOut } from 'firebase/auth';
import { Component, createContext, useCallback, useContext, useEffect, useState } from 'react';
import type React from 'react';

import { auth, googleProvider } from './firebaseClient';
import type { CloudUser } from './types';

interface CloudAuthContextValue {
  user: CloudUser | null;
  authReady: boolean;
  signingIn: boolean;
  authError: string | null;
  signInWithGoogle: () => Promise<void>;
  signOutUser: () => Promise<void>;
}

const CloudAuthContext = createContext<CloudAuthContextValue>({
  user: null,
  authReady: false,
  signingIn: false,
  authError: null,
  signInWithGoogle: async () => {},
  signOutUser: async () => {},
});

export function CloudAuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<CloudUser | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [signingIn, setSigningIn] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (fbUser) => {
      if (fbUser) {
        setUser({
          uid: fbUser.uid,
          displayName: fbUser.displayName?.trim() || 'Creator',
          photoURL: fbUser.photoURL ?? null,
          emailVerified: fbUser.emailVerified,
        });
      } else {
        setUser(null);
      }
      setAuthReady(true);
    });
    return unsubscribe;
  }, []);

  const signInWithGoogle = useCallback(async () => {
    setSigningIn(true);
    setAuthError(null);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      const code = (err as { code?: string })?.code ?? '';
      if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
        setAuthError(null);
      } else {
        console.error('[cloud:signInWithGoogle]', err);
        setAuthError('Could not complete Google sign-in. Allow popups and try again.');
      }
    } finally {
      setSigningIn(false);
    }
  }, []);

  const signOutUser = useCallback(async () => {
    setAuthError(null);
    try {
      await signOut(auth);
    } catch (err) {
      console.error('[cloud:signOutUser]', err);
      setAuthError('Could not sign out cleanly.');
    }
  }, []);

  return (
    <CloudAuthContext.Provider
      value={{
        user,
        authReady,
        signingIn,
        authError,
        signInWithGoogle,
        signOutUser,
      }}
    >
      {children}
    </CloudAuthContext.Provider>
  );
}

export function useCloudAuth(): CloudAuthContextValue {
  return useContext(CloudAuthContext);
}

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class CloudErrorBoundary extends Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  state: ErrorBoundaryState = { hasError: false, message: '' };

  static getDerivedStateFromError(error: unknown): ErrorBoundaryState {
    const raw = error instanceof Error ? error.message : String(error);
    return {
      hasError: true,
      message: raw.includes('permission') || raw.includes('PERMISSION_DENIED')
        ? 'Cloud permission error — please sign in again or retry.'
        : 'Something went wrong while syncing with cloud storage.',
    };
  }

  componentDidCatch(error: unknown) {
    console.error('[cloud:CloudErrorBoundary]', error);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div
          role="alert"
          className="rounded-2xl border border-rose-500/30 bg-rose-950/30 p-5 text-center flex flex-col items-center gap-3 max-w-md mx-auto my-8"
        >
          <p className="text-sm text-rose-200">{this.state.message}</p>
          <button
            type="button"
            onClick={() => this.setState({ hasError: false, message: '' })}
            className="min-h-[40px] px-4 rounded-xl bg-zinc-800 text-zinc-100 hover:bg-zinc-700 text-xs font-medium cursor-pointer"
          >
            Try Again
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}

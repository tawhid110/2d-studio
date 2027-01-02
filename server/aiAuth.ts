import { getApp, getApps, initializeApp, type App } from 'firebase-admin/app';
import { getAuth, type DecodedIdToken } from 'firebase-admin/auth';
import fs from 'node:fs';
import path from 'node:path';

export interface VerifiedAiUser {
  uid: string;
  email: string | null;
  emailVerified: boolean;
}

export class AuthVerificationError extends Error {
  readonly status: number;

  constructor(status: number, message: string) {
    super(message);
    this.name = 'AuthVerificationError';
    this.status = status;
  }
}

interface FirebaseAppletConfig {
  projectId?: string;
}

let cachedAdminApp: App | null = null;

function readFirebaseProjectId(): string {
  const configPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
  try {
    const raw = fs.readFileSync(configPath, 'utf8');
    const parsed = JSON.parse(raw) as FirebaseAppletConfig;
    const projectId = typeof parsed.projectId === 'string' ? parsed.projectId.trim() : '';
    if (!projectId || projectId === 'remixed-project-id') {
      throw new Error('Firebase projectId is missing or unconfigured.');
    }
    return projectId;
  } catch (err) {
    console.error('[server:aiAuth:readFirebaseProjectId]', err);
    throw new AuthVerificationError(
      503,
      'Authentication service is not configured for this project.',
    );
  }
}

function getFirebaseAdminApp(): App {
  if (cachedAdminApp) return cachedAdminApp;
  const projectId = readFirebaseProjectId();
  cachedAdminApp = getApps().length > 0 ? getApp() : initializeApp({ projectId });
  return cachedAdminApp;
}

/**
 * Extracts a Bearer token from an Authorization header string.
 * Returns null when missing or malformed.
 */
export function extractBearerToken(authHeader: unknown): string | null {
  if (typeof authHeader !== 'string') return null;
  const match = authHeader.match(/^Bearer\s+([^\s]+)$/i);
  if (!match) return null;
  const token = match[1].trim();
  return token.length > 0 ? token : null;
}

/**
 * Verifies a Firebase ID token without requiring IAM permissions
 * (checkRevoked defaults to false, verifying signature/aud/iss/exp via Google public keys).
 */
export async function verifyFirebaseBearerToken(
  authHeader: unknown,
): Promise<VerifiedAiUser> {
  const token = extractBearerToken(authHeader);
  if (!token) {
    throw new AuthVerificationError(
      401,
      'Sign in with Google to use AI Create and Auto-Fix.',
    );
  }

  let decoded: DecodedIdToken;
  try {
    const app = getFirebaseAdminApp();
    decoded = await getAuth(app).verifyIdToken(token);
  } catch (err) {
    console.warn('[server:aiAuth:verifyFirebaseBearerToken] Invalid token:', err instanceof Error ? err.message : err);
    throw new AuthVerificationError(
      401,
      'Your sign-in session expired or is invalid. Please sign in again.',
    );
  }

  if (decoded.firebase?.sign_in_provider === 'anonymous') {
    throw new AuthVerificationError(
      403,
      'Please sign in with a Google account to use AI features.',
    );
  }

  if (decoded.email_verified !== true) {
    throw new AuthVerificationError(
      403,
      'A verified Google account is required to use AI features.',
    );
  }

  return {
    uid: decoded.uid,
    email: typeof decoded.email === 'string' ? decoded.email : null,
    emailVerified: true,
  };
}

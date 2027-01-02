import type { AspectPreset } from '../../core/schema';
import { getCurrentUserIdToken } from '../cloud';

export interface AiQuotaInfo {
  remainingToday: number;
  dailyLimit: number;
  globalRemainingToday: number;
  globalDailyLimit: number;
  cooldownRemainingSec: number;
  cooldownSeconds: number;
  resetsAtUtc: string;
}

export interface AiDslResponse {
  dsl: string;
  cached?: boolean;
  quota?: AiQuotaInfo;
}

export class AiApiError extends Error {
  readonly status: number;
  readonly retryAfterSec?: number;
  readonly quota?: AiQuotaInfo;

  constructor(
    status: number,
    message: string,
    opts?: { retryAfterSec?: number; quota?: AiQuotaInfo },
  ) {
    super(message);
    this.name = 'AiApiError';
    this.status = status;
    this.retryAfterSec = opts?.retryAfterSec;
    this.quota = opts?.quota;
  }
}

async function getAuthHeaders(): Promise<Record<string, string>> {
  const token = await getCurrentUserIdToken();
  if (!token) {
    throw new AiApiError(401, 'Sign in with Google to use AI Create and Auto-Fix.');
  }
  return {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${token}`,
  };
}

interface RawAiPayload {
  dsl?: string;
  cached?: boolean;
  quota?: AiQuotaInfo;
  retryAfterSec?: number;
  error?: string;
}

export async function fetchAiQuota(): Promise<AiQuotaInfo> {
  const headers = await getAuthHeaders();
  const response = await fetch('/api/ai/quota', {
    method: 'GET',
    headers,
  });
  const payload = (await response.json().catch(() => ({}))) as RawAiPayload;
  if (!response.ok || !payload.quota) {
    throw new AiApiError(
      response.status,
      payload.error || `Could not check AI quota (${response.status}).`,
      { retryAfterSec: payload.retryAfterSec, quota: payload.quota },
    );
  }
  return payload.quota;
}

export async function requestGenerateDsl(params: {
  prompt: string;
  aspect: AspectPreset;
  currentDsl?: string;
}): Promise<AiDslResponse> {
  const headers = await getAuthHeaders();
  const response = await fetch('/api/ai/generate-dsl', {
    method: 'POST',
    headers,
    body: JSON.stringify(params),
  });
  const payload = (await response.json().catch(() => ({}))) as RawAiPayload;
  if (!response.ok || !payload.dsl) {
    throw new AiApiError(
      response.status,
      payload.error || `AI request failed (${response.status})`,
      { retryAfterSec: payload.retryAfterSec, quota: payload.quota },
    );
  }
  return {
    dsl: payload.dsl,
    cached: Boolean(payload.cached),
    quota: payload.quota,
  };
}

export async function requestFixDsl(params: {
  dsl: string;
  diagnostics: string;
}): Promise<AiDslResponse> {
  const headers = await getAuthHeaders();
  const response = await fetch('/api/ai/fix-dsl', {
    method: 'POST',
    headers,
    body: JSON.stringify(params),
  });
  const payload = (await response.json().catch(() => ({}))) as RawAiPayload;
  if (!response.ok || !payload.dsl) {
    throw new AiApiError(
      response.status,
      payload.error || `AI auto-fix failed (${response.status})`,
      { retryAfterSec: payload.retryAfterSec, quota: payload.quota },
    );
  }
  return {
    dsl: payload.dsl,
    cached: Boolean(payload.cached),
    quota: payload.quota,
  };
}

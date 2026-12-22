import { parseJsonResponseSafe } from './http';

export type HumanVerifyScope = 'load' | 'export' | 'admin';
export type CaptchaChallengeMode = 'slide' | 'code';

export interface HumanVerificationGrant {
  token: string;
  expiresAt: number;
  scope: HumanVerifyScope;
  solveMs?: number;
}

export interface CaptchaChallengeData {
  challenge: string;
  mode: CaptchaChallengeMode;
  targetPct: number;
  powSalt: string;
  powDifficulty: number;
  expiresAt: number;
  captchaImage?: string;
  elevatedSecurity: boolean;
}

export interface CaptchaSubmitPayload {
  challenge: string;
  scope: HumanVerifyScope;
  powNonce: string;
  website?: string;
  codeAnswer?: string;
  telemetry?: {
    durationMs: number;
    samples: number;
    sliderPct: number;
    variance: number;
  };
}

function hasLeadingZeroBits(bytes: Uint8Array, bits: number): boolean {
  let remaining = bits;
  for (let i = 0; i < bytes.length && remaining > 0; i++) {
    if (remaining >= 8) {
      if (bytes[i] !== 0) return false;
      remaining -= 8;
    } else {
      const mask = (0xff << (8 - remaining)) & 0xff;
      return (bytes[i] & mask) === 0;
    }
  }
  return true;
}

/**
 * Solves a lightweight SHA-256 Proof-of-Work challenge using the browser Web Crypto API.
 * Yields briefly to the event loop every batch so audio playback & UI never stutter.
 */
export async function solveProofOfWork(
  salt: string,
  difficultyBits: number,
  signal?: AbortSignal
): Promise<string> {
  const encoder = new TextEncoder();
  const maxAttempts = 1_500_000;
  const batchSize = 1000;

  for (let nonce = 0; nonce < maxAttempts; nonce++) {
    if (signal?.aborted) {
      throw new Error('Verification cancelled.');
    }
    const input = encoder.encode(`${salt}:${nonce}`);
    const digestBuf = await crypto.subtle.digest('SHA-256', input);
    if (hasLeadingZeroBits(new Uint8Array(digestBuf), difficultyBits)) {
      return String(nonce);
    }
    if (nonce > 0 && nonce % batchSize === 0) {
      await new Promise<void>((r) => window.setTimeout(r, 0));
    }
  }
  throw new Error('Could not complete browser security proof. Please refresh.');
}

export async function fetchCaptchaChallenge(
  scope: HumanVerifyScope,
  preferredMode: CaptchaChallengeMode = 'slide'
): Promise<CaptchaChallengeData> {
  const res = await fetch('/api/human-verify/challenge', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ scope, preferredMode }),
  });
  const data = await parseJsonResponseSafe<Partial<CaptchaChallengeData> & { error?: string }>(res);
  if (
    !res.ok ||
    !data.challenge ||
    !data.powSalt ||
    !data.powDifficulty ||
    !data.mode
  ) {
    throw new Error(data.error || 'Could not start security verification.');
  }
  return {
    challenge: data.challenge,
    mode: data.mode,
    targetPct: typeof data.targetPct === 'number' ? data.targetPct : 72,
    powSalt: data.powSalt,
    powDifficulty: data.powDifficulty,
    expiresAt: data.expiresAt || Date.now() + 180_000,
    captchaImage: data.captchaImage,
    elevatedSecurity: Boolean(data.elevatedSecurity),
  };
}

export async function submitCaptchaVerification(
  payload: CaptchaSubmitPayload
): Promise<{
  ok: true;
  grant: HumanVerificationGrant;
} | {
  ok: false;
  error: string;
  requireStepUp?: boolean;
  retryAfterSec?: number;
}> {
  const res = await fetch('/api/human-verify/confirm', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const data = await parseJsonResponseSafe<{
    token?: string;
    expiresAt?: number;
    scope?: HumanVerifyScope;
    solveMs?: number;
    error?: string;
    requireStepUp?: boolean;
    retryAfterSec?: number;
  }>(res);

  if (!res.ok || !data.token || !data.expiresAt) {
    return {
      ok: false,
      error: data.error || 'Verification failed. Please try again.',
      requireStepUp: Boolean(data.requireStepUp),
      retryAfterSec: data.retryAfterSec,
    };
  }

  return {
    ok: true,
    grant: {
      token: data.token,
      expiresAt: data.expiresAt,
      scope: data.scope || payload.scope,
      solveMs: typeof data.solveMs === 'number' ? data.solveMs : undefined,
    },
  };
}

import crypto from 'crypto';

export type HumanVerifyScope = 'load' | 'export' | 'admin';
export type CaptchaChallengeMode = 'slide' | 'code';

export interface HumanVerifyRequestContext {
  ip: string;
  userAgent: string;
}

interface StoredChallenge {
  nonce: string;
  ip: string;
  uaHash: string;
  scope: HumanVerifyScope;
  mode: CaptchaChallengeMode;
  targetPct: number; // 58..88 for slide mode
  powSalt: string;
  powDifficulty: number; // leading zero bits required in SHA-256(powSalt + ':' + powNonce)
  codeDigest: string | null; // HMAC-SHA256 of uppercase answer (never sent plaintext)
  issuedAt: number;
  expiresAt: number;
  attempts: number;
}

interface IpPenaltyState {
  failures: number;
  challengeCountWindow: number[];
  blockedUntil: number;
  lastFailureAt: number;
}

export interface MotionTelemetry {
  durationMs: number;
  samples: number;
  sliderPct: number;
  variance: number;
}

const VERIFY_SECRET =
  (process.env.VERIFY_SECRET || process.env.ADMIN_SESSION_SECRET || '').trim() ||
  crypto.randomBytes(32).toString('hex');

const CHALLENGE_TTL_MS = 3 * 60_000; // 3 minutes to solve code check
const SLIDE_CHALLENGE_TTL_MS = 10_000; // strict 10-second window for slide check
const HUMAN_VERIFY_TTL_MS = 10 * 60_000; // 10 minutes max token life
const ADMIN_VERIFY_TTL_MS = 5 * 60_000; // 5 minutes max token life for admin auth
const MIN_SLIDE_DWELL_MS = 120; // blocks instant bot posts while accepting fast human drags
const MIN_CODE_DWELL_MS = 850; // minimum human typing duration
const SLIDE_TOLERANCE_PCT = 8; // ±8% visual peak alignment tolerance
const MAX_CHALLENGE_ATTEMPTS = 3;
const MAX_ACTIVE_CHALLENGES = 5000;

const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // excludes 0/O/1/I ambiguity

const activeChallenges = new Map<string, StoredChallenge>();
const consumedTokenNonces = new Map<string, number>();
const ipPenalties = new Map<string, IpPenaltyState>();

function hmacSign(payload: string): string {
  return crypto.createHmac('sha256', VERIFY_SECRET).update(payload).digest('hex');
}

function safeCompareHex(a: string, b: string): boolean {
  if (!a || !b || a.length !== b.length) return false;
  try {
    return crypto.timingSafeEqual(Buffer.from(a, 'hex'), Buffer.from(b, 'hex'));
  } catch {
    return false;
  }
}

export function hashUserAgent(ua: string | undefined | null): string {
  return crypto
    .createHash('sha256')
    .update((ua || 'unknown').trim().slice(0, 200))
    .digest('hex')
    .slice(0, 16);
}

function pruneState(): void {
  const now = Date.now();
  for (const [nonce, entry] of activeChallenges.entries()) {
    if (entry.expiresAt <= now) {
      activeChallenges.delete(nonce);
    }
  }
  for (const [tokenNonce, exp] of consumedTokenNonces.entries()) {
    if (exp <= now) {
      consumedTokenNonces.delete(tokenNonce);
    }
  }
  if (ipPenalties.size > 3000) {
    for (const [ip, state] of ipPenalties.entries()) {
      const fresh = state.challengeCountWindow.filter((ts) => now - ts < 5 * 60_000);
      if (fresh.length === 0 && state.blockedUntil <= now && now - state.lastFailureAt > 15 * 60_000) {
        ipPenalties.delete(ip);
      } else {
        state.challengeCountWindow = fresh;
      }
    }
  }
}

function getOrCreatePenalty(ip: string): IpPenaltyState {
  let state = ipPenalties.get(ip);
  if (!state) {
    state = { failures: 0, challengeCountWindow: [], blockedUntil: 0, lastFailureAt: 0 };
    ipPenalties.set(ip, state);
  }
  const now = Date.now();
  state.challengeCountWindow = state.challengeCountWindow.filter((ts) => now - ts < 2 * 60_000);
  if (state.failures > 0 && now - state.lastFailureAt > 10 * 60_000) {
    state.failures = 0;
  }
  return state;
}

function recordFailure(ip: string): { blockedSec: number; failures: number } {
  const state = getOrCreatePenalty(ip);
  const now = Date.now();
  state.failures += 1;
  state.lastFailureAt = now;

  let blockMs = 0;
  if (state.failures >= 9) blockMs = 5 * 60_000;
  else if (state.failures >= 6) blockMs = 2 * 60_000;
  else if (state.failures >= 3) blockMs = 35_000;

  if (blockMs > 0) {
    state.blockedUntil = Math.max(state.blockedUntil, now + blockMs);
  }
  return {
    blockedSec: state.blockedUntil > now ? Math.ceil((state.blockedUntil - now) / 1000) : 0,
    failures: state.failures,
  };
}

function clearSoftPenalty(ip: string): void {
  const state = ipPenalties.get(ip);
  if (state) {
    state.failures = Math.max(0, state.failures - 2);
  }
}

export function getIpBlockStatus(ip: string): { blocked: boolean; retryAfterSec: number } {
  const state = ipPenalties.get(ip);
  if (!state) return { blocked: false, retryAfterSec: 0 };
  const now = Date.now();
  if (state.blockedUntil > now) {
    return { blocked: true, retryAfterSec: Math.ceil((state.blockedUntil - now) / 1000) };
  }
  return { blocked: false, retryAfterSec: 0 };
}

function hasLeadingZeroBits(digest: Buffer, bits: number): boolean {
  let remaining = bits;
  for (let i = 0; i < digest.length && remaining > 0; i++) {
    if (remaining >= 8) {
      if (digest[i] !== 0) return false;
      remaining -= 8;
    } else {
      const mask = (0xff << (8 - remaining)) & 0xff;
      return (digest[i] & mask) === 0;
    }
  }
  return true;
}

function generateChallengeCode(length = 5): string {
  const bytes = crypto.randomBytes(length);
  let out = '';
  for (let i = 0; i < length; i++) {
    out += CODE_ALPHABET[bytes[i] % CODE_ALPHABET.length];
  }
  return out;
}

function escapeXml(ch: string): string {
  if (ch === '&') return '&amp;';
  if (ch === '<') return '&lt;';
  if (ch === '>') return '&gt;';
  return ch;
}

/**
 * Generates a distorted, anti-OCR SVG data image for step-up verification.
 * Plaintext code is never returned in JSON or HTML attributes.
 */
function buildCaptchaSvgDataUri(code: string): string {
  const w = 186;
  const h = 54;
  const rnd = () => crypto.randomBytes(2).readUInt16BE(0) / 65535;

  const noiseLines: string[] = [];
  for (let i = 0; i < 6; i++) {
    const x1 = Math.round(rnd() * w);
    const y1 = Math.round(rnd() * h);
    const cx = Math.round(rnd() * w);
    const cy = Math.round(rnd() * h);
    const x2 = Math.round(rnd() * w);
    const y2 = Math.round(rnd() * h);
    const color = i % 2 === 0 ? '#08CB00' : '#97D7FF';
    const op = (0.18 + rnd() * 0.2).toFixed(2);
    noiseLines.push(
      `<path d="M ${x1} ${y1} Q ${cx} ${cy} ${x2} ${y2}" stroke="${color}" stroke-opacity="${op}" stroke-width="1.6" fill="none"/>`
    );
  }

  const dots: string[] = [];
  for (let i = 0; i < 24; i++) {
    const cx = Math.round(rnd() * w);
    const cy = Math.round(rnd() * h);
    const r = (0.9 + rnd() * 1.3).toFixed(1);
    const color = i % 3 === 0 ? '#FFA239' : '#9ED3DC';
    dots.push(`<circle cx="${cx}" cy="${cy}" r="${r}" fill="${color}" fill-opacity="0.28"/>`);
  }

  const palette = ['#E8FFE6', '#9ED3DC', '#97D7FF', '#FFE2B5', '#08CB00'];
  const chars = code.split('').map((ch, idx) => {
    const x = 22 + idx * 33 + Math.round((rnd() - 0.5) * 6);
    const y = 34 + Math.round((rnd() - 0.5) * 8);
    const rot = Math.round((rnd() - 0.5) * 34);
    const skew = Math.round((rnd() - 0.5) * 14);
    const fill = palette[(idx + Math.floor(rnd() * palette.length)) % palette.length];
    return `<text x="${x}" y="${y}" transform="rotate(${rot} ${x} ${y}) skewX(${skew})" fill="${fill}" font-family="monospace" font-size="27" font-weight="800" letter-spacing="1">${escapeXml(ch)}</text>`;
  });

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}"><rect width="${w}" height="${h}" rx="10" fill="#0B110B"/>${noiseLines.join('')}${dots.join('')}${chars.join('')}</svg>`;
  return `data:image/svg+xml;base64,${Buffer.from(svg, 'utf-8').toString('base64')}`;
}

export function issueSecurityChallenge(
  ctx: HumanVerifyRequestContext,
  scope: HumanVerifyScope,
  preferredMode?: 'slide' | 'code'
): {
  ok: true;
  payload: {
    challenge: string;
    mode: CaptchaChallengeMode;
    targetPct: number;
    powSalt: string;
    powDifficulty: number;
    expiresAt: number;
    captchaImage?: string;
    elevatedSecurity: boolean;
  };
} | {
  ok: false;
  status: number;
  error: string;
  retryAfterSec?: number;
} {
  pruneState();
  const block = getIpBlockStatus(ctx.ip);
  if (block.blocked) {
    return {
      ok: false,
      status: 429,
      retryAfterSec: block.retryAfterSec,
      error: `Too many failed checks. Security cooldown active for ${block.retryAfterSec}s.`,
    };
  }

  const state = getOrCreatePenalty(ctx.ip);
  const now = Date.now();
  state.challengeCountWindow.push(now);

  // Automatic step-up to distorted SVG code + higher PoW when traffic looks automated/bursty or for admin auth
  const isAdmin = scope === 'admin';
  const bursty = state.challengeCountWindow.length >= (isAdmin ? 3 : 8);
  const hasFailures = state.failures >= (isAdmin ? 1 : 2);
  const elevatedSecurity = isAdmin || bursty || hasFailures;
  const mode: CaptchaChallengeMode =
    elevatedSecurity || preferredMode === 'code' ? 'code' : 'slide';

  const powDifficulty = isAdmin ? (bursty || hasFailures ? 16 : 15) : elevatedSecurity ? 15 : 13;
  const nonce = crypto.randomBytes(16).toString('hex');
  const powSalt = crypto.randomBytes(12).toString('hex');
  const targetPct = 58 + (crypto.randomBytes(1)[0] % 30); // 58%..87%
  const issuedAt = now;
  const expiresAt = issuedAt + (mode === 'slide' ? SLIDE_CHALLENGE_TTL_MS : CHALLENGE_TTL_MS);
  const uaHash = hashUserAgent(ctx.userAgent);

  let codeDigest: string | null = null;
  let captchaImage: string | undefined;
  if (mode === 'code') {
    const code = generateChallengeCode(5);
    codeDigest = hmacSign(`${nonce}.${code}.code`);
    captchaImage = buildCaptchaSvgDataUri(code);
  }

  if (activeChallenges.size >= MAX_ACTIVE_CHALLENGES) {
    const oldestKey = activeChallenges.keys().next().value;
    if (oldestKey) activeChallenges.delete(oldestKey);
  }

  activeChallenges.set(nonce, {
    nonce,
    ip: ctx.ip,
    uaHash,
    scope,
    mode,
    targetPct,
    powSalt,
    powDifficulty,
    codeDigest,
    issuedAt,
    expiresAt,
    attempts: 0,
  });

  const sig = hmacSign(`${nonce}.${issuedAt}.${scope}.${mode}.${uaHash}.challenge`);
  return {
    ok: true,
    payload: {
      challenge: `${nonce}.${issuedAt}.${scope}.${mode}.${sig}`,
      mode,
      targetPct,
      powSalt,
      powDifficulty,
      expiresAt,
      ...(captchaImage ? { captchaImage } : {}),
      elevatedSecurity,
    },
  };
}

export function confirmSecurityChallenge(
  ctx: HumanVerifyRequestContext,
  input: {
    challenge: string;
    scope: HumanVerifyScope;
    powNonce: string;
    honeypot?: string;
    codeAnswer?: string;
    telemetry?: Partial<MotionTelemetry>;
  }
): {
  ok: true;
  token: string;
  expiresAt: number;
  scope: HumanVerifyScope;
  solveMs: number;
} | {
  ok: false;
  status: number;
  error: string;
  requireStepUp?: boolean;
  retryAfterSec?: number;
} {
  pruneState();
  const block = getIpBlockStatus(ctx.ip);
  if (block.blocked) {
    return {
      ok: false,
      status: 429,
      retryAfterSec: block.retryAfterSec,
      error: `Too many failed checks. Please wait ${block.retryAfterSec}s before trying again.`,
    };
  }

  // Honeypot trap: real humans never populate hidden bot trap field
  if (typeof input.honeypot === 'string' && input.honeypot.trim().length > 0) {
    const pen = recordFailure(ctx.ip);
    return {
      ok: false,
      status: 403,
      retryAfterSec: pen.blockedSec || undefined,
      requireStepUp: true,
      error: 'Automated submission detected. Please complete the security code.',
    };
  }

  const parts = (input.challenge || '').trim().split('.');
  if (parts.length !== 5) {
    return { ok: false, status: 400, error: 'Invalid security challenge.' };
  }

  const [nonce, issuedAtStr, scope, mode, sig] = parts;
  const uaHash = hashUserAgent(ctx.userAgent);
  const expectedSig = hmacSign(`${nonce}.${issuedAtStr}.${scope}.${mode}.${uaHash}.challenge`);
  if (!safeCompareHex(sig, expectedSig) || scope !== input.scope) {
    recordFailure(ctx.ip);
    return { ok: false, status: 403, error: 'Security challenge signature mismatch.' };
  }

  const entry = activeChallenges.get(nonce);
  if (!entry || entry.scope !== input.scope || entry.ip !== ctx.ip || entry.uaHash !== uaHash) {
    return { ok: false, status: 403, error: 'Challenge expired or already used. Please refresh.' };
  }

  const now = Date.now();
  if (
    entry.expiresAt <= now ||
    (entry.mode === 'slide' && now - entry.issuedAt > SLIDE_CHALLENGE_TTL_MS)
  ) {
    activeChallenges.delete(nonce);
    return {
      ok: false,
      status: 403,
      error:
        entry.mode === 'slide'
          ? 'Expired (over 10s). Generating a new slide...'
          : 'Challenge expired. Please complete a fresh check.',
    };
  }

  entry.attempts += 1;
  if (entry.attempts > MAX_CHALLENGE_ATTEMPTS) {
    activeChallenges.delete(nonce);
    const pen = recordFailure(ctx.ip);
    return {
      ok: false,
      status: 429,
      retryAfterSec: pen.blockedSec || undefined,
      requireStepUp: true,
      error: 'Too many attempts for this challenge. Please solve the new code check.',
    };
  }

  // Verify SHA-256 Proof-of-Work
  const powNonce = typeof input.powNonce === 'string' ? input.powNonce.trim() : '';
  if (!/^[a-zA-Z0-9_-]{1,32}$/.test(powNonce)) {
    const pen = recordFailure(ctx.ip);
    return {
      ok: false,
      status: 400,
      retryAfterSec: pen.blockedSec || undefined,
      error: 'Missing browser security proof. Please try again.',
    };
  }
  const digest = crypto
    .createHash('sha256')
    .update(`${entry.powSalt}:${powNonce}`)
    .digest();
  if (!hasLeadingZeroBits(digest, entry.powDifficulty)) {
    const pen = recordFailure(ctx.ip);
    return {
      ok: false,
      status: 403,
      retryAfterSec: pen.blockedSec || undefined,
      requireStepUp: true,
      error: 'Security proof verification failed. Please retry.',
    };
  }

  // Enforce human interaction dwell time & mode-specific validation
  const elapsedMs = now - entry.issuedAt;
  if (entry.mode === 'slide') {
    if (elapsedMs < MIN_SLIDE_DWELL_MS) {
      const pen = recordFailure(ctx.ip);
      return {
        ok: false,
        status: 429,
        retryAfterSec: pen.blockedSec || undefined,
        requireStepUp: pen.failures >= 2,
        error: 'Slide completed too quickly. Drag steadily to the target marker.',
      };
    }
    const tel = input.telemetry || {};
    const sliderPct = Number(tel.sliderPct);
    const samples = Number(tel.samples);
    const durationMs = Number(tel.durationMs);
    if (
      !Number.isFinite(sliderPct) ||
      Math.abs(sliderPct - entry.targetPct) > SLIDE_TOLERANCE_PCT
    ) {
      const pen = recordFailure(ctx.ip);
      return {
        ok: false,
        status: 400,
        retryAfterSec: pen.blockedSec || undefined,
        requireStepUp: pen.failures >= 2,
        error: 'Align the handle with the green target marker.',
      };
    }
    if (!Number.isFinite(samples) || samples < 2 || !Number.isFinite(durationMs) || durationMs < 60) {
      activeChallenges.delete(nonce);
      const pen = recordFailure(ctx.ip);
      return {
        ok: false,
        status: 403,
        retryAfterSec: pen.blockedSec || undefined,
        requireStepUp: true,
        error: 'Please slide manually or complete the verification code.',
      };
    }
  } else {
    if (elapsedMs < MIN_CODE_DWELL_MS) {
      const pen = recordFailure(ctx.ip);
      return {
        ok: false,
        status: 429,
        retryAfterSec: pen.blockedSec || undefined,
        error: 'Code submitted too quickly. Please try again.',
      };
    }
    const answer = (input.codeAnswer || '').replace(/\s+/g, '').toUpperCase();
    if (!answer || answer.length !== 5 || !entry.codeDigest) {
      const pen = recordFailure(ctx.ip);
      return {
        ok: false,
        status: 400,
        retryAfterSec: pen.blockedSec || undefined,
        error: 'Enter the 5-character verification code shown.',
      };
    }
    const actualDigest = hmacSign(`${nonce}.${answer}.code`);
    if (!safeCompareHex(actualDigest, entry.codeDigest)) {
      const pen = recordFailure(ctx.ip);
      if (entry.attempts >= MAX_CHALLENGE_ATTEMPTS) {
        activeChallenges.delete(nonce);
      }
      return {
        ok: false,
        status: 403,
        retryAfterSec: pen.blockedSec || undefined,
        requireStepUp: true,
        error:
          entry.attempts >= MAX_CHALLENGE_ATTEMPTS
            ? 'Incorrect code. Loading a fresh verification code...'
            : 'Code did not match. Please try again.',
      };
    }
  }

  // Consume single-use nonce so challenge can never be replayed
  activeChallenges.delete(nonce);
  clearSoftPenalty(ctx.ip);

  const tokenNonce = crypto.randomBytes(16).toString('hex');
  const ttlMs = input.scope === 'admin' ? ADMIN_VERIFY_TTL_MS : HUMAN_VERIFY_TTL_MS;
  const expiresAt = now + ttlMs;
  const ipHash = crypto.createHash('sha256').update(ctx.ip).digest('hex').slice(0, 16);
  const tokenSig = hmacSign(
    `${input.scope}.${tokenNonce}.${expiresAt}.${ipHash}.${uaHash}.token`
  );
  const token = `${input.scope}.${tokenNonce}.${expiresAt}.${tokenSig}`;

  const solveMs = Math.max(100, now - entry.issuedAt);
  return { ok: true, token, expiresAt, scope: input.scope, solveMs };
}

export function recordAdminAuthFailure(ip: string): { blockedSec: number; failures: number } {
  return recordFailure(ip);
}

export function verifyBoundHumanToken(
  rawToken: string,
  expectedScope: HumanVerifyScope,
  ctx: HumanVerifyRequestContext
): boolean {
  const trimmed = (rawToken || '').trim();
  if (!trimmed) return false;
  const parts = trimmed.split('.');
  if (parts.length !== 4) return false;
  const [scope, tokenNonce, expStr, sig] = parts;
  if (scope !== expectedScope || !tokenNonce || !expStr || !sig) return false;
  const exp = Number(expStr);
  if (!Number.isFinite(exp) || exp <= Date.now()) return false;
  if (consumedTokenNonces.has(tokenNonce)) return false;

  const ipHash = crypto.createHash('sha256').update(ctx.ip).digest('hex').slice(0, 16);
  const uaHash = hashUserAgent(ctx.userAgent);
  const expectedSig = hmacSign(
    `${scope}.${tokenNonce}.${expStr}.${ipHash}.${uaHash}.token`
  );
  return safeCompareHex(sig, expectedSig);
}

export function consumeBoundHumanToken(
  rawToken: string,
  expectedScope: HumanVerifyScope,
  ctx: HumanVerifyRequestContext
): boolean {
  pruneState();
  if (!verifyBoundHumanToken(rawToken, expectedScope, ctx)) {
    return false;
  }
  const parts = rawToken.trim().split('.');
  const tokenNonce = parts[1];
  const exp = Number(parts[2]);
  if (!tokenNonce || !Number.isFinite(exp)) return false;
  if (consumedTokenNonces.size > 5000) {
    const oldest = consumedTokenNonces.keys().next().value;
    if (oldest) consumedTokenNonces.delete(oldest);
  }
  consumedTokenNonces.set(tokenNonce, exp);
  return true;
}

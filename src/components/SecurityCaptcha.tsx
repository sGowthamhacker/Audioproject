import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Check,
  Loader2,
  RefreshCw,
  ShieldCheck,
  ShieldAlert,
  ChevronRight,
  Lock,
} from 'lucide-react';
import {
  CaptchaChallengeData,
  CaptchaChallengeMode,
  HumanVerificationGrant,
  HumanVerifyScope,
  fetchCaptchaChallenge,
  solveProofOfWork,
  submitCaptchaVerification,
} from '../utils/humanVerify';

interface SecurityCaptchaProps {
  scope: HumanVerifyScope;
  compact?: boolean;
  highlighted?: boolean;
  disabled?: boolean;
  inactivityTimeoutMs?: number;
  resetKey?: number;
  onVerified: (grant: HumanVerificationGrant) => void;
  onExpired: (reason: 'inactive' | 'expired') => void;
}

type CaptchaState = 'idle' | 'loading' | 'challenge' | 'submitting' | 'verified';

export const SecurityCaptcha: React.FC<SecurityCaptchaProps> = ({
  scope,
  compact = false,
  highlighted = false,
  disabled = false,
  inactivityTimeoutMs = 3 * 60_000, // 3 minutes idle auto-reset
  resetKey = 0,
  onVerified,
  onExpired,
}) => {
  const [state, setState] = useState<CaptchaState>('idle');
  const [challenge, setChallenge] = useState<CaptchaChallengeData | null>(null);
  const [powNonce, setPowNonce] = useState<string | null>(null);
  const [powSolving, setPowSolving] = useState(false);
  const [codeInput, setCodeInput] = useState('');
  const [honeypot, setHoneypot] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [cooldownSec, setCooldownSec] = useState(0);
  const [sliderPct, setSliderPct] = useState(0);
  const [isDragging, setIsDragging] = useState(false);
  const [expiredReason, setExpiredReason] = useState<'inactive' | 'expired' | null>(null);
  const [expiresAt, setExpiresAt] = useState<number>(0);
  const [solvedTimeText, setSolvedTimeText] = useState<string | null>(null);

  const trackRef = useRef<HTMLDivElement | null>(null);
  const dragStartAtRef = useRef<number>(0);
  const dragSamplesRef = useRef<number[]>([]);
  const powAbortRef = useRef<AbortController | null>(null);
  const lastActivityRef = useRef<number>(Date.now());
  const onExpiredRef = useRef(onExpired);
  onExpiredRef.current = onExpired;

  // Countdown timer when rate-limited / cooled down
  useEffect(() => {
    if (cooldownSec <= 0) return;
    const t = window.setInterval(() => {
      setCooldownSec((prev) => {
        if (prev <= 1) {
          setErrorMsg(null);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(t);
  }, [cooldownSec]);

  // Only auto-reset uncompleted code challenges after their 3-min TTL.
  // Slide challenges are checked on submit: if >10s, server rejects and we generate a new slide.
  useEffect(() => {
    if (state !== 'challenge' || !challenge?.expiresAt || challenge.mode === 'slide') return;
    const remainingMs = challenge.expiresAt - Date.now();
    const resetToIdle = () => {
      powAbortRef.current?.abort();
      setIsDragging(false);
      setSliderPct(0);
      setCodeInput('');
      setPowNonce(null);
      setPowSolving(false);
      setState('idle');
      setChallenge(null);
      setExpiredReason('expired');
    };
    if (remainingMs <= 0) {
      resetToIdle();
      return;
    }
    const timer = window.setTimeout(resetToIdle, remainingMs);
    return () => window.clearTimeout(timer);
  }, [state, challenge]);

  // Auto-reset verified state on inactivity OR token expiration
  useEffect(() => {
    if (state !== 'verified') return;
    lastActivityRef.current = Date.now();
    const markActive = () => {
      lastActivityRef.current = Date.now();
    };
    const events: Array<keyof WindowEventMap> = ['pointerdown', 'keydown', 'scroll', 'touchstart'];
    for (const ev of events) window.addEventListener(ev, markActive, { passive: true });

    const checker = window.setInterval(() => {
      const now = Date.now();
      if (expiresAt > 0 && now >= expiresAt) {
        setState('idle');
        setChallenge(null);
        setPowNonce(null);
        setExpiresAt(0);
        setExpiredReason('expired');
        onExpiredRef.current('expired');
      } else if (now - lastActivityRef.current >= inactivityTimeoutMs) {
        setState('idle');
        setChallenge(null);
        setPowNonce(null);
        setExpiresAt(0);
        setExpiredReason('inactive');
        onExpiredRef.current('inactive');
      }
    }, 5000);

    return () => {
      for (const ev of events) window.removeEventListener(ev, markActive);
      window.clearInterval(checker);
    };
  }, [state, expiresAt, inactivityTimeoutMs]);

  useEffect(() => {
    return () => {
      powAbortRef.current?.abort();
    };
  }, []);

  const defaultMode: CaptchaChallengeMode = scope === 'admin' ? 'code' : 'slide';
  const prevResetKeyRef = useRef(resetKey);

  useEffect(() => {
    if (prevResetKeyRef.current === resetKey) return;
    prevResetKeyRef.current = resetKey;
    powAbortRef.current?.abort();
    setState('idle');
    setChallenge(null);
    setPowNonce(null);
    setPowSolving(false);
    setCodeInput('');
    setSliderPct(0);
    setExpiresAt(0);
    setExpiredReason(null);
    setErrorMsg(null);
    setSolvedTimeText(null);
  }, [resetKey]);

  const loadChallenge = useCallback(
    async (preferredMode: CaptchaChallengeMode = defaultMode, preserveNotice = false) => {
      if (disabled || cooldownSec > 0) return;
      if (!preserveNotice) {
        setErrorMsg(null);
      }
      powAbortRef.current?.abort();
      const abort = new AbortController();
      powAbortRef.current = abort;

      setExpiredReason(null);
      setSolvedTimeText(null);
      setCodeInput('');
      setSliderPct(0);
      setPowNonce(null);
      setPowSolving(false);
      setState('loading');

      try {
        const data = await fetchCaptchaChallenge(scope, preferredMode);
        if (abort.signal.aborted) return;
        setChallenge(data);
        setState('challenge');
        setPowSolving(true);

        const solved = await solveProofOfWork(data.powSalt, data.powDifficulty, abort.signal);
        if (!abort.signal.aborted) {
          setPowNonce(solved);
          setPowSolving(false);
        }
      } catch (err) {
        if (abort.signal.aborted) return;
        setState('idle');
        setChallenge(null);
        setPowSolving(false);
        const msg = err instanceof Error ? err.message : 'Security check unavailable.';
        const secMatch = /(\d+)s/.exec(msg);
        if (secMatch && /wait|cooldown|too many/i.test(msg)) {
          setCooldownSec(Math.max(1, Number(secMatch[1])));
        }
        setErrorMsg(msg);
      }
    },
    [scope, disabled, cooldownSec, defaultMode]
  );

  const finalizeSubmission = useCallback(
    async (params: {
      codeAnswer?: string;
      telemetry?: {
        durationMs: number;
        samples: number;
        sliderPct: number;
        variance: number;
      };
    }) => {
      if (!challenge || state === 'submitting') return;
      setErrorMsg(null);
      setState('submitting');

      let resolvedPow = powNonce;
      if (!resolvedPow) {
        try {
          resolvedPow = await solveProofOfWork(challenge.powSalt, challenge.powDifficulty);
          setPowNonce(resolvedPow);
        } catch (err) {
          setState('challenge');
          setErrorMsg(err instanceof Error ? err.message : 'Security proof failed.');
          return;
        }
      }

      const result = await submitCaptchaVerification({
        challenge: challenge.challenge,
        scope,
        powNonce: resolvedPow,
        website: honeypot,
        codeAnswer: params.codeAnswer,
        telemetry: params.telemetry,
      });

      if (!result.ok) {
        if (result.retryAfterSec) {
          setCooldownSec(result.retryAfterSec);
        }
        setErrorMsg(result.error);
        if (result.requireStepUp) {
          setChallenge(null);
          setPowNonce(null);
          setCodeInput('');
          setSliderPct(0);
          if (!result.retryAfterSec) {
            void loadChallenge('code');
          } else {
            setState('idle');
          }
        } else if (challenge.mode === 'slide' && /expired/i.test(result.error)) {
          setChallenge(null);
          setPowNonce(null);
          setSliderPct(0);
          setErrorMsg('Expired — try the new slide.');
          void loadChallenge('slide', true);
        } else {
          setSliderPct(0);
          setState('challenge');
        }
        return;
      }

      lastActivityRef.current = Date.now();
      setExpiresAt(result.grant.expiresAt);
      setSolvedTimeText(
        typeof result.grant.solveMs === 'number'
          ? `${(Math.max(100, result.grant.solveMs) / 1000).toFixed(1)}s`
          : null
      );
      setChallenge(null);
      setPowNonce(null);
      setCodeInput('');
      setSliderPct(0);
      setErrorMsg(null);
      setExpiredReason(null);
      setState('verified');
      onVerified(result.grant);
    },
    [challenge, state, powNonce, scope, honeypot, loadChallenge, onVerified]
  );

  const computeVariance = (samples: number[]): number => {
    if (samples.length < 2) return 0;
    const deltas: number[] = [];
    for (let i = 1; i < samples.length; i++) deltas.push(samples[i] - samples[i - 1]);
    const mean = deltas.reduce((a, b) => a + b, 0) / deltas.length;
    return deltas.reduce((a, b) => a + (b - mean) ** 2, 0) / deltas.length;
  };

  const updatePointerPct = (clientX: number): number => {
    const rect = trackRef.current?.getBoundingClientRect();
    if (!rect || rect.width <= 0) return 0;
    const pct = Math.max(0, Math.min(100, ((clientX - rect.left) / rect.width) * 100));
    setSliderPct(pct);
    dragSamplesRef.current.push(pct);
    return pct;
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (state !== 'challenge' || !challenge || challenge.mode !== 'slide' || cooldownSec > 0) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    setIsDragging(true);
    setErrorMsg(null);
    dragStartAtRef.current = Date.now();
    dragSamplesRef.current = [];
    updatePointerPct(e.clientX);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isDragging) return;
    updatePointerPct(e.clientX);
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isDragging || !challenge) return;
    setIsDragging(false);
    const finalPct = updatePointerPct(e.clientX);
    const durationMs = Math.max(0, Date.now() - dragStartAtRef.current);
    const samples = dragSamplesRef.current.length;
    const variance = computeVariance(dragSamplesRef.current);

    if (Math.abs(finalPct - challenge.targetPct) <= 8) {
      setSliderPct(challenge.targetPct);
      void finalizeSubmission({
        telemetry: { durationMs, samples, sliderPct: finalPct, variance },
      });
    } else {
      setSliderPct(0);
      setErrorMsg('Align the handle with the target line.');
    }
  };

  const borderClass =
    state === 'verified'
      ? 'border-[var(--st-accent-border)] bg-[var(--st-accent-soft)]'
      : highlighted || errorMsg || cooldownSec > 0
        ? 'border-[#FFA239] bg-[#FFA239]/10 ring-1 ring-[#FFA239]/35'
        : 'border-[var(--st-border-strong)] bg-[var(--st-well-soft)]';

  return (
    <div
      className={`relative rounded-xl border transition-all duration-200 ${
        compact ? 'px-3.5 py-2.5 w-full sm:w-auto sm:min-w-[265px]' : 'px-4 py-3.5 w-full'
      } ${borderClass}`}
    >
      {/* Hidden honeypot trap for bots / automated autofill */}
      <div aria-hidden="true" className="absolute -left-[9999px] h-px w-px overflow-hidden opacity-0">
        <label>
          Website
          <input
            type="text"
            tabIndex={-1}
            autoComplete="off"
            value={honeypot}
            onChange={(e) => setHoneypot(e.target.value)}
          />
        </label>
      </div>

      {/* Header Row / Idle Trigger */}
      <div className="flex items-center justify-between gap-2.5 sm:gap-3">
        <button
          type="button"
          role="checkbox"
          aria-checked={state === 'verified'}
          aria-busy={state === 'loading' || state === 'submitting'}
          disabled={disabled || cooldownSec > 0 || state === 'loading' || state === 'submitting' || state === 'verified'}
          onClick={() => {
            if (state === 'idle') void loadChallenge(defaultMode);
          }}
          className="flex items-center gap-3 min-h-[44px] flex-1 min-w-0 text-left cursor-pointer disabled:cursor-default focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--st-accent)] rounded-md"
        >
          <span
            className={`${compact ? 'w-5 h-5 rounded' : 'w-6 h-6 rounded-md'} flex items-center justify-center border-2 transition-all duration-150 shrink-0 ${
              state === 'verified'
                ? 'border-[var(--st-accent)] bg-[var(--st-accent)] text-white shadow-sm'
                : highlighted || cooldownSec > 0
                  ? 'border-[#FFA239] bg-[var(--st-card)]'
                  : 'border-[var(--st-border-strong)] bg-[var(--st-card)] hover:border-[var(--st-accent)]'
            }`}
          >
            {state === 'loading' || state === 'submitting' ? (
              <Loader2 className="w-3.5 h-3.5 text-[var(--st-accent-ink)] animate-spin" />
            ) : state === 'verified' ? (
              <Check className="w-3.5 h-3.5 stroke-[3]" />
            ) : cooldownSec > 0 ? (
              <Lock className="w-3 h-3 text-[var(--st-amber-ink)]" />
            ) : null}
          </span>

          <span className="min-w-0 flex-1">
            <span className={`block font-semibold text-[var(--st-ink)] leading-tight ${compact ? 'text-xs' : 'text-sm'}`}>
              {cooldownSec > 0
                ? `Try again in ${cooldownSec}s`
                : state === 'verified'
                  ? 'Verified'
                  : state === 'loading'
                    ? 'Checking...'
                    : state === 'submitting'
                      ? 'Verifying...'
                      : state === 'challenge'
                        ? challenge?.mode === 'code'
                          ? 'Enter the code'
                          : 'Slide to target'
                        : 'I am not a robot'}
            </span>
            <span
              aria-live="polite"
              className={`block leading-snug mt-0.5 ${compact ? 'text-[10px]' : 'text-[11px]'} ${
                state === 'verified'
                  ? 'text-[var(--st-accent-ink)] font-medium'
                  : errorMsg || highlighted || expiredReason
                    ? 'text-[var(--st-peach-ink)] font-medium'
                    : 'text-[var(--st-ink-muted)]'
              }`}
            >
              {cooldownSec > 0
                ? 'Too many attempts'
                : state === 'verified'
                  ? (
                    <>
                      {scope === 'export'
                        ? 'Ready to export'
                        : scope === 'admin'
                          ? 'Ready to sign in'
                          : 'Ready to load'}
                      {solvedTimeText && (
                        <span className="ml-1.5 font-mono tabular-nums text-[var(--st-ink-faint)] font-normal">
                          · {solvedTimeText}
                        </span>
                      )}
                    </>
                  )
                  : state === 'challenge'
                    ? challenge?.mode === 'code'
                      ? 'Type the 5 characters below'
                      : 'Drag handle to the target line'
                    : expiredReason === 'inactive'
                      ? 'Reset after inactivity'
                      : expiredReason === 'expired'
                        ? 'Expired — tap to verify again'
                        : highlighted
                          ? scope === 'export'
                            ? 'Verify to export'
                            : scope === 'admin'
                              ? 'Verify to sign in'
                              : 'Verify to continue'
                          : 'Tap to verify'}
            </span>
          </span>
        </button>

        <div className="flex items-center gap-1.5 shrink-0 pl-2 sm:pl-2.5 border-l border-[var(--st-divider)]">
          {state === 'challenge' && (
            <button
              type="button"
              onClick={() => void loadChallenge(challenge?.mode === 'code' ? 'code' : 'slide')}
              aria-label="Refresh security challenge"
              title="New challenge"
              className="w-9 h-9 sm:w-7 sm:h-7 inline-flex items-center justify-center rounded-md text-[var(--st-ink-muted)] hover:text-[var(--st-ink)] hover:bg-[var(--st-hover-bg)] cursor-pointer"
            >
              <RefreshCw className="w-4 h-4 sm:w-3.5 sm:h-3.5" />
            </button>
          )}
          {errorMsg || cooldownSec > 0 ? (
            <ShieldAlert className="w-4 h-4 text-[var(--st-amber-ink)] shrink-0" />
          ) : (
            <ShieldCheck
              className={`w-4 h-4 shrink-0 ${
                state === 'verified'
                  ? 'text-[var(--st-accent-ink)]'
                  : highlighted
                    ? 'text-[var(--st-amber-ink)]'
                    : 'text-[var(--st-sky-ink)]'
              }`}
            />
          )}
        </div>
      </div>

      {/* Interactive Challenge Body */}
      {state === 'challenge' && challenge && (
        <div className="mt-3 pt-3 border-t border-[var(--st-divider)] space-y-2.5">
          {challenge.mode === 'slide' ? (
            <>
              <div
                ref={trackRef}
                onPointerDown={handlePointerDown}
                onPointerMove={handlePointerMove}
                onPointerUp={handlePointerUp}
                onPointerCancel={() => {
                  setIsDragging(false);
                  setSliderPct(0);
                }}
                role="slider"
                aria-label="Slide handle to the target marker"
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={Math.round(sliderPct)}
                tabIndex={0}
                className="relative h-12 sm:h-10 rounded-lg border border-[var(--st-border-strong)] bg-[var(--st-card)] overflow-hidden touch-none select-none cursor-grab active:cursor-grabbing"
              >
                {/* Filled progress trail */}
                <div
                  className="absolute inset-y-0 left-0 bg-[var(--st-accent-soft)] transition-none"
                  style={{ width: `${sliderPct}%` }}
                />

                {/* Target peak zone */}
                <div
                  aria-hidden="true"
                  className="absolute inset-y-1 w-10 -ml-5 rounded border border-dashed border-[var(--st-accent)] bg-[var(--st-accent-soft)] pointer-events-none"
                  style={{ left: `${challenge.targetPct}%` }}
                />
                <div
                  aria-hidden="true"
                  className="absolute inset-y-0 w-0.5 -ml-[1px] bg-[var(--st-accent)] pointer-events-none"
                  style={{ left: `${challenge.targetPct}%` }}
                />

                {/* Helper label */}
                {sliderPct < 8 && (
                  <span className="absolute inset-0 flex items-center justify-center text-xs sm:text-[11px] font-medium text-[var(--st-ink-faint)] pointer-events-none pl-7">
                    Drag to target marker
                  </span>
                )}

                {/* Draggable handle */}
                <div
                  className="absolute top-1 bottom-1 w-10 sm:w-9 -ml-5 sm:-ml-[18px] rounded-md bg-[var(--st-accent)] text-white flex items-center justify-center shadow-md pointer-events-none"
                  style={{ left: `${Math.max(5, Math.min(95, sliderPct))}%` }}
                >
                  <ChevronRight className="w-4 h-4 stroke-[2.75]" />
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 text-xs sm:text-[11px]">
                <button
                  type="button"
                  onClick={() => void loadChallenge('code')}
                  className="min-h-[36px] sm:min-h-[28px] px-1 text-[var(--st-sky-ink)] hover:underline font-medium cursor-pointer"
                >
                  Use code instead
                </button>
              </div>
            </>
          ) : (
            <div className="space-y-2.5">
              <div className="flex flex-wrap sm:flex-nowrap items-center gap-2">
                {challenge.captchaImage && (
                  <img
                    src={challenge.captchaImage}
                    alt="Verification code image"
                    className="h-12 w-[156px] sm:w-[186px] rounded-lg border border-[var(--st-border-strong)] bg-[#0B110B] select-none pointer-events-none shrink-0"
                  />
                )}
                <input
                  type="text"
                  inputMode="text"
                  autoComplete="off"
                  autoCapitalize="characters"
                  maxLength={5}
                  value={codeInput}
                  onChange={(e) => setCodeInput(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''))}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      if (codeInput.length === 5) {
                        void finalizeSubmission({ codeAnswer: codeInput });
                      }
                    }
                  }}
                  placeholder="CODE"
                  aria-label="Enter 5-character security code"
                  className="min-w-[110px] flex-1 h-12 px-3 rounded-lg border border-[var(--st-border-strong)] bg-[var(--st-card)] text-base sm:text-sm font-mono font-bold tracking-[0.22em] text-center uppercase text-[var(--st-ink)] placeholder:text-[var(--st-ink-faint)] focus:outline-none focus:border-[var(--st-accent)]"
                />
              </div>

              <div className="flex items-center justify-between gap-2">
                {!challenge.elevatedSecurity ? (
                  <button
                    type="button"
                    onClick={() => void loadChallenge('slide')}
                    className="min-h-[40px] sm:min-h-[32px] text-xs sm:text-[11px] text-[var(--st-sky-ink)] hover:underline font-medium cursor-pointer"
                  >
                    Use slider instead
                  </button>
                ) : (
                  <span />
                )}
                <button
                  type="button"
                  disabled={codeInput.length !== 5 || powSolving}
                  onClick={() => void finalizeSubmission({ codeAnswer: codeInput })}
                  className="studio-btn-primary min-h-[44px] sm:min-h-[36px] px-5 sm:px-4 rounded-lg text-xs font-semibold disabled:opacity-45 cursor-pointer whitespace-nowrap active:scale-[0.98]"
                >
                  {powSolving ? 'Checking...' : 'Verify'}
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {errorMsg && (
        <p role="alert" className="mt-2 text-xs sm:text-[11px] font-medium text-[var(--st-peach-ink)]">
          {errorMsg}
        </p>
      )}
    </div>
  );
};

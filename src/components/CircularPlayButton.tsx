import React from 'react';
import { Pause, Play } from 'lucide-react';

interface CircularPlayButtonProps {
  isPlaying: boolean;
  progress?: number;
  size?: 'sm' | 'md' | 'lg';
  variant?: 'primary' | 'card' | 'row';
  selected?: boolean;
  asSpan?: boolean;
  artworkSrc?: string;
  ariaLabel?: string;
  onClick?: (e: React.MouseEvent<HTMLButtonElement>) => void;
}

const SIZE_CONFIG = {
  sm: {
    outer: 'w-9 h-9',
    inner: 'w-7 h-7',
    icon: 'w-3.5 h-3.5',
    strokeWidth: 3.25,
  },
  md: {
    outer: 'w-11 h-11',
    inner: 'w-[34px] h-[34px]',
    icon: 'w-4 h-4',
    strokeWidth: 3,
  },
  lg: {
    outer: 'w-[64px] h-[64px]',
    inner: 'w-[50px] h-[50px]',
    icon: 'w-5 h-5',
    strokeWidth: 3,
  },
} as const;

export const CircularPlayButton: React.FC<CircularPlayButtonProps> = ({
  isPlaying,
  progress = 0,
  size = 'md',
  variant = 'primary',
  selected = false,
  asSpan = false,
  artworkSrc,
  ariaLabel,
  onClick,
}) => {
  const cfg = SIZE_CONFIG[size];
  const clamped = Math.max(0, Math.min(1, progress));
  const r = 21.5;
  const circumference = 2 * Math.PI * r;
  const dashOffset = circumference * (1 - clamped);
  const showProgressArc = isPlaying || clamped > 0.005;
  const hasArtwork = Boolean(artworkSrc);

  let innerSurfaceClass = '';
  if (hasArtwork) {
    if (isPlaying) {
      innerSurfaceClass =
        'text-white ring-2 ring-[var(--st-accent)] shadow-md';
    } else if (variant === 'primary' || selected) {
      innerSurfaceClass =
        'text-white ring-1 ring-[var(--st-accent)] shadow-sm';
    } else {
      innerSurfaceClass =
        'text-white border border-white/30 shadow-sm group-hover:border-[var(--st-accent)]';
    }
  } else if (isPlaying) {
    innerSurfaceClass =
      'studio-btn-primary shadow-md';
  } else if (variant === 'primary' || selected) {
    innerSurfaceClass =
      'studio-btn-primary';
  } else if (variant === 'card') {
    innerSurfaceClass =
      'bg-[var(--st-card-solid)] text-[var(--st-ink)] backdrop-blur-sm border border-[var(--st-border-strong)] shadow-sm group-hover:bg-[var(--st-accent)] group-hover:text-white group-hover:border-[var(--st-accent)]';
  } else {
    innerSurfaceClass =
      'bg-[var(--st-chip-bg)] text-[var(--st-ink)] border border-[var(--st-border)] group-hover:bg-[var(--st-accent)] group-hover:text-white group-hover:border-[var(--st-accent)]';
  }

  const trackColor = isPlaying
    ? 'var(--st-accent-soft)'
    : 'var(--st-border)';

  const arcColor = isPlaying ? 'var(--st-accent)' : 'var(--st-sky-ink)';

  const visualContent = (
    <>
      {isPlaying && (
        <span
          aria-hidden="true"
          className="absolute inset-0 rounded-full bg-[var(--st-accent-soft)] animate-pulse motion-reduce:animate-none pointer-events-none"
        />
      )}

      <svg
        viewBox="0 0 48 48"
        aria-hidden="true"
        className="absolute inset-0 w-full h-full pointer-events-none"
      >
        <circle
          cx="24"
          cy="24"
          r={r}
          fill="none"
          stroke={trackColor}
          strokeWidth={cfg.strokeWidth}
        />
        {showProgressArc && (
          <circle
            cx="24"
            cy="24"
            r={r}
            fill="none"
            stroke={arcColor}
            strokeWidth={cfg.strokeWidth}
            strokeLinecap="round"
            strokeDasharray={circumference}
            strokeDashoffset={dashOffset}
            transform="rotate(-90 24 24)"
          />
        )}
      </svg>

      <span
        className={`relative z-10 ${cfg.inner} rounded-full overflow-hidden flex items-center justify-center transition-all duration-200 ${innerSurfaceClass}`}
      >
        {hasArtwork && (
          <>
            <img
              src={artworkSrc}
              alt=""
              aria-hidden="true"
              referrerPolicy="no-referrer"
              className={`absolute inset-0 w-full h-full object-cover object-center pointer-events-none select-none transition-transform duration-200 ${
                isPlaying ? 'scale-110' : 'group-hover:scale-110'
              }`}
            />
            <span
              aria-hidden="true"
              className={`absolute inset-0 transition-colors duration-200 ${
                isPlaying
                  ? 'bg-black/40'
                  : variant === 'primary' || selected
                    ? 'bg-black/45 group-hover:bg-black/35'
                    : 'bg-black/52 group-hover:bg-black/36'
              }`}
            />
          </>
        )}
        <span className="relative z-10 flex items-center justify-center">
          {isPlaying ? (
            <Pause className={`${cfg.icon} fill-current drop-shadow-[0_1px_2px_rgba(0,0,0,0.65)]`} />
          ) : (
            <Play className={`${cfg.icon} fill-current ml-0.5 drop-shadow-[0_1px_2px_rgba(0,0,0,0.65)]`} />
          )}
        </span>
      </span>
    </>
  );

  if (asSpan) {
    return (
      <span
        className={`relative inline-flex items-center justify-center ${cfg.outer} shrink-0 transition-transform duration-150 group-hover:scale-105`}
      >
        {visualContent}
      </span>
    );
  }

  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={ariaLabel}
      className={`group relative inline-flex items-center justify-center ${cfg.outer} rounded-full shrink-0 cursor-pointer hover:scale-105 active:scale-95 transition-transform duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--st-accent)]`}
    >
      {visualContent}
    </button>
  );
};

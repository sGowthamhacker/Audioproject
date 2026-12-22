import React from 'react';
import { Pause, Play } from 'lucide-react';

interface CircularPlayButtonProps {
  isPlaying: boolean;
  progress?: number;
  size?: 'sm' | 'md' | 'lg';
  variant?: 'primary' | 'card' | 'row';
  selected?: boolean;
  asSpan?: boolean;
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
  ariaLabel,
  onClick,
}) => {
  const cfg = SIZE_CONFIG[size];
  const clamped = Math.max(0, Math.min(1, progress));
  const r = 21.5;
  const circumference = 2 * Math.PI * r;
  const dashOffset = circumference * (1 - clamped);
  const showProgressArc = isPlaying || clamped > 0.005;

  let innerSurfaceClass = '';
  if (isPlaying) {
    innerSurfaceClass =
      'bg-[#0B120B] text-[#08CB00] border border-[#08CB00]/75 shadow-md shadow-[#08CB00]/25';
  } else if (variant === 'primary' || selected) {
    innerSurfaceClass =
      'bg-[#08CB00] text-black shadow-lg shadow-[#08CB00]/25 group-hover:brightness-110';
  } else if (variant === 'card') {
    innerSurfaceClass =
      'bg-[#FFFDF6]/14 text-[#FFFDF6] backdrop-blur-sm border border-[#FFFDF6]/20 group-hover:bg-[#08CB00] group-hover:text-black group-hover:border-[#08CB00]';
  } else {
    innerSurfaceClass =
      'bg-[var(--st-chip-bg)] text-[var(--st-ink)] border border-[var(--st-border)] group-hover:bg-[#08CB00] group-hover:text-black group-hover:border-[#08CB00]';
  }

  const trackColor = isPlaying
    ? 'rgba(8, 203, 0, 0.22)'
    : variant === 'card'
      ? 'rgba(255, 253, 246, 0.16)'
      : 'var(--st-border)';

  const arcColor = isPlaying ? '#08CB00' : 'var(--st-sky-ink)';

  const visualContent = (
    <>
      {isPlaying && (
        <span
          aria-hidden="true"
          className="absolute inset-0 rounded-full bg-[#08CB00]/18 animate-pulse motion-reduce:animate-none pointer-events-none"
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
            style={
              isPlaying
                ? { filter: 'drop-shadow(0 0 4px rgba(8, 203, 0, 0.55))' }
                : undefined
            }
          />
        )}
      </svg>

      <span
        className={`relative z-10 ${cfg.inner} rounded-full flex items-center justify-center transition-all duration-200 ${innerSurfaceClass}`}
      >
        {isPlaying ? (
          <Pause className={`${cfg.icon} fill-current`} />
        ) : (
          <Play className={`${cfg.icon} fill-current ml-0.5`} />
        )}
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
      className={`group relative inline-flex items-center justify-center ${cfg.outer} rounded-full shrink-0 cursor-pointer hover:scale-105 active:scale-95 transition-transform duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#08CB00]`}
    >
      {visualContent}
    </button>
  );
};

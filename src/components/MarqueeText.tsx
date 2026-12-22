import React, { useEffect, useRef, useState } from 'react';

interface MarqueeTextProps {
  text: string;
  className?: string;
  alwaysScroll?: boolean;
  speedSec?: number;
}

export const MarqueeText: React.FC<MarqueeTextProps> = ({
  text,
  className = '',
  alwaysScroll = false,
  speedSec = 16,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const measureRef = useRef<HTMLSpanElement | null>(null);
  const [shouldScroll, setShouldScroll] = useState(alwaysScroll);

  useEffect(() => {
    if (alwaysScroll) {
      setShouldScroll(true);
      return;
    }

    const checkOverflow = () => {
      const container = containerRef.current;
      const measure = measureRef.current;
      if (!container || !measure) return;
      setShouldScroll(measure.scrollWidth > container.clientWidth + 4);
    };

    checkOverflow();
    const observer = new ResizeObserver(checkOverflow);
    if (containerRef.current) observer.observe(containerRef.current);
    if (measureRef.current) observer.observe(measureRef.current);
    return () => observer.disconnect();
  }, [text, alwaysScroll]);

  return (
    <div
      ref={containerRef}
      className={`relative overflow-hidden whitespace-nowrap max-w-full ${
        shouldScroll ? 'studio-marquee-wrap studio-marquee-mask' : ''
      } ${className}`}
    >
      {/* Hidden measurement span when auto-detecting overflow */}
      {!alwaysScroll && (
        <span
          ref={measureRef}
          aria-hidden="true"
          className="invisible absolute whitespace-nowrap pointer-events-none"
        >
          {text}
        </span>
      )}

      {shouldScroll ? (
        <div
          className="studio-marquee-track"
          style={{ ['--marquee-duration' as string]: `${speedSec}s` }}
        >
          <span className="pr-10">{text}</span>
          <span className="pr-10" aria-hidden="true">
            {text}
          </span>
        </div>
      ) : (
        <span className="block truncate">{text}</span>
      )}
    </div>
  );
};

import React from 'react';

interface BrandLogoProps {
  className?: string;
}

export const BrandLogo: React.FC<BrandLogoProps> = ({ className = 'w-8 h-8' }) => {
  return (
    <svg
      viewBox="0 0 40 40"
      fill="none"
      aria-hidden="true"
      className={`${className} shrink-0`}
    >
      <rect
        x="1"
        y="1"
        width="38"
        height="38"
        rx="11"
        fill="#0B110B"
        stroke="#08CB00"
        strokeOpacity="0.65"
        strokeWidth="1.75"
      />
      <circle
        cx="20"
        cy="20"
        r="12.5"
        stroke="#08CB00"
        strokeOpacity="0.22"
        strokeWidth="1.5"
        strokeDasharray="4 3"
      />
      <rect x="10.5" y="17" width="2.6" height="6" rx="1.3" fill="#9ED3DC" />
      <rect x="14.7" y="12.5" width="2.8" height="15" rx="1.4" fill="#08CB00" />
      <rect x="19" y="9" width="2.8" height="22" rx="1.4" fill="#08CB00" />
      <rect x="23.3" y="13.5" width="2.8" height="13" rx="1.4" fill="#97D7FF" />
      <rect x="27.5" y="17" width="2.6" height="6" rx="1.3" fill="#FFA239" />
    </svg>
  );
};

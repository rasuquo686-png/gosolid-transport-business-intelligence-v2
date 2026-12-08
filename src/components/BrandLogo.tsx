import React from 'react';

interface BrandLogoProps {
  variant?: 'dark' | 'light';
  compact?: boolean;
}

export const BrandLogo: React.FC<BrandLogoProps> = ({ variant = 'dark', compact = false }) => {
  const isDarkSurface = variant === 'dark';

  return (
    <div className="flex items-center gap-3 select-none">
      {/* Geometric GoSolid Shield & Roadway Crest */}
      <svg
        width="36"
        height="36"
        viewBox="0 0 40 40"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className="shrink-0"
        aria-hidden="true"
      >
        <rect
          x="1"
          y="1"
          width="38"
          height="38"
          rx="8"
          fill={isDarkSurface ? '#16161A' : '#0E0E11'}
          stroke="#C9A227"
          strokeWidth="1.5"
        />
        {/* Executive Roadway / Chevron Monogram */}
        <path
          d="M11 25.5L17.5 13H22.5L16 25.5H11Z"
          fill="#E2BE4E"
        />
        <path
          d="M19.5 25.5L26 13H30L23.5 25.5H19.5Z"
          fill="#FFFFFF"
          fillOpacity="0.92"
        />
        <rect x="11" y="28" width="18" height="1.75" rx="0.875" fill="#C9A227" />
      </svg>

      {!compact && (
        <div className="min-w-0">
          <div
            className={`font-display text-[17px] font-bold tracking-tight leading-none whitespace-nowrap ${
              isDarkSurface ? 'text-white' : 'text-[#111113]'
            }`}
          >
            GoSolid <span className="text-[#C9A227]">Transport</span>
          </div>
          <div
            className={`text-[11px] font-medium tracking-wide mt-1 whitespace-nowrap ${
              isDarkSurface ? 'text-neutral-400' : 'text-neutral-500'
            }`}
          >
            Maryland Executive Mobility
          </div>
        </div>
      )}
    </div>
  );
};

import React from 'react';

export interface KaamSaathiLogoProps {
  variant?: 'icon' | 'horizontal' | 'compact';
  theme?: 'light' | 'dark' | 'monochrome';
  size?: 'sm' | 'md' | 'lg' | 'xl';
  showTagline?: boolean;
  className?: string;
}

const SIZE_MAP = {
  sm: { box: 28, title: 'text-base', badge: 'text-[10px]' },
  md: { box: 34, title: 'text-lg', badge: 'text-[10px]' },
  lg: { box: 46, title: 'text-2xl', badge: 'text-xs' },
  xl: { box: 68, title: 'text-3xl sm:text-4xl', badge: 'text-xs' },
};

/**
 * KaamSaathi AI Brand Mark:
 * Geometric emblem combining:
 * 1) Connected human figure (head node + grounded stance)
 * 2) Interlocking bridge arcs connecting skills & opportunities
 * 3) Upward trajectory accent toward growth
 */
export const KaamSaathiLogo: React.FC<KaamSaathiLogoProps> = ({
  variant = 'horizontal',
  theme = 'light',
  size = 'md',
  showTagline = false,
  className = '',
}) => {
  const dims = SIZE_MAP[size];

  const palette =
    theme === 'monochrome'
      ? {
          bg: '#202B28',
          bgStroke: '#202B28',
          primaryArc: '#FFFFFF',
          secondaryArc: '#D4DCD8',
          node: '#FFFFFF',
          wordmark: 'text-[#202B28]',
          ai: 'text-[#202B28]',
          tagline: 'text-[#53615C]',
        }
      : theme === 'dark'
      ? {
          bg: '#0E3D30',
          bgStroke: '#2B6E5C',
          primaryArc: '#F8F8F2',
          secondaryArc: '#2DD4BF',
          node: '#F2B544',
          wordmark: 'text-white',
          ai: 'text-[#F2B544]',
          tagline: 'text-[#D4E4DE]',
        }
      : {
          bg: '#124C3B',
          bgStroke: '#0C362A',
          primaryArc: '#F8F8F2',
          secondaryArc: '#2DD4BF',
          node: '#F2B544',
          wordmark: 'text-[#202B28]',
          ai: 'text-[#0D9488]',
          tagline: 'text-[#53615C]',
        };

  const markSvg = (
    <svg
      width={dims.box}
      height={dims.box}
      viewBox="0 0 64 64"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      role="img"
      aria-label="KaamSaathi AI logo mark"
      className="shrink-0"
    >
      <rect
        x="2"
        y="2"
        width="60"
        height="60"
        rx="16"
        fill={palette.bg}
        stroke={palette.bgStroke}
        strokeWidth="2"
      />
      {/* Interlocking ecosystem opportunity bridge arc */}
      <path
        d="M17 44C17 31.5 25.5 24 38 24C42.5 24 46 25.5 48.5 28"
        stroke={palette.secondaryArc}
        strokeWidth="4.4"
        strokeLinecap="round"
      />
      {/* Upward human & progress arch */}
      <path
        d="M22 47L32 28L45 41"
        stroke={palette.primaryArc}
        strokeWidth="4.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      {/* Forward growth trajectory */}
      <path
        d="M36 22L47 17L45 27"
        stroke={palette.node}
        strokeWidth="3.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      {/* Central human capability node */}
      <circle cx="32" cy="18.5" r="4.6" fill={palette.node} />
    </svg>
  );

  if (variant === 'icon') {
    return <span className={`inline-flex items-center justify-center shrink-0 ${className}`}>{markSvg}</span>;
  }

  if (variant === 'compact') {
    return (
      <span className={`inline-flex items-center gap-2 whitespace-nowrap shrink-0 ${className}`}>
        {markSvg}
        <span className={`font-extrabold tracking-tight font-display ${dims.title} ${palette.wordmark}`}>
          KaamSaathi
        </span>
      </span>
    );
  }

  return (
    <span className={`inline-flex items-center gap-2.5 whitespace-nowrap shrink-0 ${className}`}>
      {markSvg}
      <span className="flex flex-col leading-none">
        <span className={`font-extrabold tracking-tight font-display ${dims.title} ${palette.wordmark}`}>
          KaamSaathi<span className={palette.ai}> AI</span>
        </span>
        {showTagline && (
          <span className={`text-[10px] font-medium tracking-wide mt-1 ${palette.tagline}`}>
            Every Skill. Every Opportunity.
          </span>
        )}
      </span>
    </span>
  );
};

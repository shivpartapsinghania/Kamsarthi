import React, { useEffect, useRef, useState } from 'react';
import { HardHat } from 'lucide-react';

interface RevealBlockProps {
  children: React.ReactNode;
  className?: string;
  delayMs?: number;
}

export const RevealBlock: React.FC<RevealBlockProps> = ({
  children,
  className = '',
  delayMs = 0,
}) => {
  const ref = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const el = ref.current;
    if (!el || typeof IntersectionObserver === 'undefined') {
      setVisible(true);
      return;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            setVisible(true);
            observer.unobserve(entry.target);
          }
        }
      },
      { threshold: 0.08, rootMargin: '0px 0px -24px 0px' }
    );

    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  return (
    <div
      ref={ref}
      style={{ transitionDelay: `${delayMs}ms` }}
      className={`transition-[opacity,transform] duration-500 ease-out will-change-transform ${
        visible ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-3'
      } ${className}`}
    >
      {children}
    </div>
  );
};

interface AnimatedCounterProps {
  target: number;
  prefix?: string;
  suffix?: string;
  decimals?: number;
  durationMs?: number;
}

export const AnimatedCounter: React.FC<AnimatedCounterProps> = ({
  target,
  prefix = '',
  suffix = '',
  decimals = 0,
  durationMs = 850,
}) => {
  const [display, setDisplay] = useState<number>(target);
  const hasAnimated = useRef(false);
  const ref = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    if (prefersReduced || hasAnimated.current) {
      setDisplay(target);
      return;
    }

    const el = ref.current;
    if (!el || typeof IntersectionObserver === 'undefined') {
      setDisplay(target);
      return;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting && !hasAnimated.current) {
          hasAnimated.current = true;
          const startTime = performance.now();
          const step = (now: number) => {
            const progress = Math.min(1, (now - startTime) / durationMs);
            const eased = 1 - Math.pow(1 - progress, 3);
            setDisplay(target * eased);
            if (progress < 1) {
              requestAnimationFrame(step);
            } else {
              setDisplay(target);
            }
          };
          requestAnimationFrame(step);
          observer.disconnect();
        }
      },
      { threshold: 0.2 }
    );

    observer.observe(el);
    return () => observer.disconnect();
  }, [target, durationMs]);

  const formatted =
    decimals > 0
      ? display.toLocaleString('en-IN', {
          minimumFractionDigits: decimals,
          maximumFractionDigits: decimals,
        })
      : Math.round(display).toLocaleString('en-IN');

  return (
    <span ref={ref} className="tabular-nums">
      {prefix}
      {formatted}
      {suffix}
    </span>
  );
};

interface SafeImageProps {
  src: string;
  alt: string;
  className?: string;
  fallbackTitle?: string;
  loading?: 'lazy' | 'eager';
}

export const SafeImage: React.FC<SafeImageProps> = ({
  src,
  alt,
  className = '',
  fallbackTitle,
  loading = 'lazy',
}) => {
  const [failed, setFailed] = useState(false);

  if (failed || !src) {
    return (
      <div
        className={`flex flex-col items-center justify-center bg-gradient-to-br from-[#124C3B] to-[#0D9488] text-[#F8F8F2] p-6 text-center ${className}`}
        role="img"
        aria-label={alt}
      >
        <HardHat className="w-8 h-8 text-[#F2B544] mb-2" />
        <span className="text-xs font-semibold tracking-tight">{fallbackTitle || alt}</span>
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      loading={loading}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={className}
    />
  );
};

export const SkeletonBlock: React.FC<{ className?: string }> = ({ className = 'h-24 w-full rounded-xl' }) => (
  <div className={`ks-skeleton ${className}`} aria-hidden="true" />
);

/* Custom lightweight editorial SVG illustrations for workflows */
export const TradeRadarIllustration: React.FC<{ className?: string }> = ({ className = 'w-14 h-14' }) => (
  <svg viewBox="0 0 64 64" fill="none" className={className} aria-hidden="true">
    <rect width="64" height="64" rx="16" fill="#E9F2EE" />
    <circle cx="32" cy="32" r="20" stroke="#0D9488" strokeOpacity="0.28" strokeWidth="1.5" strokeDasharray="3 3" />
    <circle cx="32" cy="32" r="12" stroke="#124C3B" strokeOpacity="0.45" strokeWidth="1.5" />
    <path d="M32 16C25.37 16 20 21.37 20 28C20 36.25 32 48 32 48C32 48 44 36.25 44 28C44 21.37 38.63 16 32 16Z" fill="#124C3B" />
    <circle cx="32" cy="27.5" r="4.5" fill="#F2B544" />
  </svg>
);

export const WorkDiaryLedgerIllustration: React.FC<{ className?: string }> = ({ className = 'w-14 h-14' }) => (
  <svg viewBox="0 0 64 64" fill="none" className={className} aria-hidden="true">
    <rect width="64" height="64" rx="16" fill="#FEF6E6" />
    <rect x="16" y="12" width="32" height="40" rx="5" fill="#FFFFFF" stroke="#124C3B" strokeWidth="2" />
    <path d="M22 22H42M22 30H38M22 38H32" stroke="#0D9488" strokeWidth="2.2" strokeLinecap="round" />
    <circle cx="43" cy="43" r="8" fill="#124C3B" />
    <path d="M39.5 43L42 45.5L46.5 40.5" stroke="#F2B544" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

export const SkillGrowthIllustration: React.FC<{ className?: string }> = ({ className = 'w-14 h-14' }) => (
  <svg viewBox="0 0 64 64" fill="none" className={className} aria-hidden="true">
    <rect width="64" height="64" rx="16" fill="#E9F2EE" />
    <rect x="12" y="18" width="40" height="28" rx="6" fill="#124C3B" />
    <path d="M28 26.5L39 32L28 37.5V26.5Z" fill="#F2B544" />
    <path d="M18 50H46" stroke="#0D9488" strokeWidth="2.5" strokeLinecap="round" />
    <circle cx="32" cy="50" r="3" fill="#F2B544" />
  </svg>
);

export const SafetyShieldIllustration: React.FC<{ className?: string }> = ({ className = 'w-14 h-14' }) => (
  <svg viewBox="0 0 64 64" fill="none" className={className} aria-hidden="true">
    <rect width="64" height="64" rx="16" fill="#E9F2EE" />
    <path d="M32 12L48 18.5V31C48 41.2 41.2 49.4 32 52.5C22.8 49.4 16 41.2 16 31V18.5L32 12Z" fill="#124C3B" />
    <path d="M26 32L30 36L39 27" stroke="#F2B544" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

export type VoiceOrbState = 'idle' | 'listening' | 'thinking' | 'processing' | 'speaking' | 'error' | 'offline';

export const VoiceOrbIllustration: React.FC<{ state?: VoiceOrbState; size?: 'sm' | 'md' | 'lg' }> = ({
  state = 'idle',
  size = 'md',
}) => {
  const dim = size === 'sm' ? 'w-11 h-11' : size === 'lg' ? 'w-24 h-24' : 'w-16 h-16';
  const normalized = state === 'processing' ? 'thinking' : state;

  const ringBg =
    normalized === 'listening'
      ? 'from-[#0D9488] via-[#124C3B] to-[#F2B544]'
      : normalized === 'speaking'
      ? 'from-[#124C3B] via-[#0D9488] to-[#124C3B]'
      : normalized === 'thinking'
      ? 'from-[#F2B544] via-[#0D9488] to-[#124C3B]'
      : normalized === 'error'
      ? 'from-rose-600 via-rose-500 to-amber-500'
      : normalized === 'offline'
      ? 'from-slate-500 via-slate-600 to-slate-700'
      : 'from-[#124C3B] to-[#0D9488]';

  const activeWave = normalized === 'listening' || normalized === 'speaking';

  return (
    <div
      className={`relative ${dim} flex items-center justify-center shrink-0`}
      data-orb-state={normalized}
      aria-label={`KaamSaathi AI status: ${normalized}`}
    >
      <div
        className={`absolute inset-0 rounded-full bg-gradient-to-tr ${ringBg} opacity-25 ${
          normalized === 'offline' ? '' : 'ks-orb-breathe'
        }`}
      />
      <div
        className={`relative w-[78%] h-[78%] rounded-full bg-gradient-to-br ${ringBg} flex items-center justify-center shadow-md border border-white/25`}
      >
        {normalized === 'error' ? (
          <span className="text-white font-mono font-extrabold text-sm">!</span>
        ) : normalized === 'offline' ? (
          <span className="w-3 h-0.5 rounded-full bg-white/80" />
        ) : (
          <div className="flex items-center gap-1 h-5">
            <span
              className={`w-1 rounded-full bg-[#F2B544] ${
                activeWave ? 'h-4 ks-orb-wave' : normalized === 'thinking' ? 'h-3 ks-orb-wave' : 'h-2'
              }`}
            />
            <span
              style={{ animationDelay: '150ms' }}
              className={`w-1 rounded-full bg-white ${
                activeWave ? 'h-5 ks-orb-wave' : normalized === 'thinking' ? 'h-2 ks-orb-wave' : 'h-3.5'
              }`}
            />
            <span
              style={{ animationDelay: '300ms' }}
              className={`w-1 rounded-full bg-[#F2B544] ${
                activeWave ? 'h-4 ks-orb-wave' : normalized === 'thinking' ? 'h-3 ks-orb-wave' : 'h-2'
              }`}
            />
          </div>
        )}
      </div>
    </div>
  );
};

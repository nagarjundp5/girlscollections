import React from 'react';

export interface ArchLoaderProps {
  size?: 'card' | 'hero' | 'page';
  blurDataUrl?: string;
  className?: string;
}

/**
 * Pure-CSS Temple Arch branded placeholder/loader.
 * Animates only stroke-dashoffset/opacity/transform; static under prefers-reduced-motion.
 */
export const ArchLoader: React.FC<ArchLoaderProps> = ({
  size = 'card',
  blurDataUrl,
  className = '',
}) => {
  const isPage = size === 'page';
  const isHero = size === 'hero';
  const archSizeClass = isPage
    ? 'w-28 h-36 sm:w-32 sm:h-40'
    : isHero
    ? 'w-20 h-24 sm:w-24 sm:h-28'
    : 'w-14 h-[72px] sm:w-16 sm:h-20';

  return (
    <div
      aria-hidden={!isPage}
      className={`relative w-full h-full flex flex-col items-center justify-center overflow-hidden select-none ${
        isPage ? 'bg-[#FAF6EE] text-[#1A1E3A]' : 'bg-gradient-to-b from-[#FAF6EE] to-[#F7ECEE]'
      } ${className}`}
    >
      {/* Optional tiny blurred color preview behind the arch */}
      {blurDataUrl && (
        <div
          aria-hidden="true"
          className="absolute inset-0 bg-cover bg-center scale-110 blur-md opacity-55 pointer-events-none"
          style={{ backgroundImage: `url(${blurDataUrl})` }}
        />
      )}

      {/* Subtle diagonal shimmer sweep (transform only) */}
      {!isPage && (
        <div
          aria-hidden="true"
          className="arch-shimmer-anim pointer-events-none absolute inset-y-0 -left-1/2 w-1/2 bg-gradient-to-r from-transparent via-white/45 to-transparent"
        />
      )}

      {/* Temple Arch Silhouette SVG */}
      <svg
        viewBox="0 0 100 120"
        fill="none"
        className={`relative z-10 ${archSizeClass}`}
        aria-hidden="true"
      >
        <path
          d="M 10 112 L 10 52 C 10 22 26 8 50 8 C 74 8 90 22 90 52 L 90 112 Z"
          fill={isPage ? '#1A1E3A' : '#FAF6EE'}
          fillOpacity={isPage ? 0.05 : 0.72}
          stroke="#C88A7B"
          strokeWidth={isPage ? 2.2 : 2}
          strokeLinecap="round"
          strokeLinejoin="round"
          className="arch-stroke-anim"
        />
        <path
          d="M 18 108 L 18 53 C 18 28 31 16 50 16 C 69 16 82 28 82 53 L 82 108"
          stroke="#C88A7B"
          strokeOpacity={0.35}
          strokeWidth={1}
          strokeLinecap="round"
        />
      </svg>

      {isPage && (
        <div className="arch-wordmark-anim relative z-10 mt-4 text-center space-y-1">
          <p className="font-serif text-sm sm:text-base font-semibold tracking-[0.22em] text-[#1A1E3A]">
            THE GIRLS COLLECTIONS
          </p>
          <p className="font-sans text-[11px] tracking-[0.16em] uppercase text-[#C88A7B]">
            Loading
          </p>
        </div>
      )}
    </div>
  );
};

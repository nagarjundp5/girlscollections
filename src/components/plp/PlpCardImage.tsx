'use client';

import React, { useState, useEffect } from 'react';
import { getOptimizedImageUrl } from '@/lib/cloudinary';

interface PlpCardImageProps {
  src: string;
  fallbackSrc?: string;
  alt: string;
  eager?: boolean;
}

export const PlpCardImage: React.FC<PlpCardImageProps> = ({
  src,
  fallbackSrc,
  alt,
  eager = false,
}) => {
  const [retryStep, setRetryStep] = useState<0 | 1 | 2 | 3>(0);

  useEffect(() => {
    setRetryStep(0);
  }, [src, fallbackSrc]);

  const primaryUrl = src ? getOptimizedImageUrl(src, 600) : '';
  const secondaryUrl = fallbackSrc && fallbackSrc !== src ? getOptimizedImageUrl(fallbackSrc, 600) : '';

  let activeSrc = primaryUrl;
  if (retryStep === 1 && primaryUrl) {
    activeSrc = `${primaryUrl}${primaryUrl.includes('?') ? '&' : '?'}cb=1`;
  } else if (retryStep === 2 && secondaryUrl) {
    activeSrc = secondaryUrl;
  }

  if (!activeSrc || retryStep >= 3 || (retryStep === 2 && !secondaryUrl)) {
    return (
      <div className="w-full h-full aspect-[3/4] flex flex-col items-center justify-center bg-[#FAF6EE] text-[#6B6F85] font-sans text-xs px-3 text-center">
        <span className="font-serif text-sm text-[#1C1417]/70">The Girls Collections</span>
      </div>
    );
  }

  return (
    <div className="relative w-full h-full aspect-[3/4] bg-[#FAF6EE]">
      <img
        src={activeSrc}
        alt={alt}
        draggable={false}
        loading={eager ? 'eager' : 'lazy'}
        decoding={eager ? 'sync' : 'async'}
        fetchPriority={eager ? 'high' : 'auto'}
        onError={() => {
          setRetryStep((prev) => {
            if (prev === 0) return 1;
            if (prev === 1) return secondaryUrl ? 2 : 3;
            return 3;
          });
        }}
        className="w-full h-full object-contain block select-none"
        style={{
          WebkitUserDrag: 'none',
          WebkitTouchCallout: 'none',
          userSelect: 'none',
        } as React.CSSProperties}
      />
    </div>
  );
};

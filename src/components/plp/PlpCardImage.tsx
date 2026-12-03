'use client';

import React, { useState, useEffect } from 'react';
import { getOptimizedImageUrl, clBlur } from '@/lib/cloudinary';
import { ArchLoader } from '@/components/ui/ArchLoader';

interface PlpCardImageProps {
  src: string;
  alt: string;
  eager?: boolean;
}

export const PlpCardImage: React.FC<PlpCardImageProps> = ({ src, alt, eager = false }) => {
  const [loaded, setLoaded] = useState(false);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setLoaded(false);
    setFailed(false);
  }, [src]);

  const resolvedSrc = src ? getOptimizedImageUrl(src, 400) : '';
  const isCloudinary = !!src && (!src.startsWith('/') && (!src.startsWith('http') || src.includes('res.cloudinary.com')));
  const srcSet = isCloudinary
    ? `${getOptimizedImageUrl(src, 320)} 320w, ${getOptimizedImageUrl(src, 480)} 480w, ${getOptimizedImageUrl(src, 640)} 640w`
    : undefined;
  const blurUrl = isCloudinary ? clBlur(src) : undefined;

  if (!resolvedSrc || failed) {
    return (
      <div className="w-full h-full flex items-center justify-center bg-[#FAF6EE] text-neutral-400 font-sans text-xs">
        No Image
      </div>
    );
  }

  return (
    <div className="relative w-full h-full bg-[#FAF6EE]">
      {!loaded && <ArchLoader size="card" blurDataUrl={blurUrl} />}
      <img
        src={resolvedSrc}
        srcSet={srcSet}
        sizes="(max-width: 768px) 50vw, 25vw"
        alt={alt}
        loading={eager ? 'eager' : 'lazy'}
        decoding={eager ? 'sync' : 'async'}
        fetchPriority={eager ? 'high' : 'auto'}
        onLoad={() => setLoaded(true)}
        onError={() => {
          if (process.env.NODE_ENV !== 'production') {
            console.warn('[PLP Image] Failed to load:', resolvedSrc);
          }
          setFailed(true);
        }}
        className={`w-full h-full object-contain block transition-opacity duration-[250ms] ${
          loaded ? 'opacity-100' : 'opacity-0'
        }`}
      />
    </div>
  );
};

'use client';

import React, { useState, useEffect } from 'react';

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

  if (!src || failed) {
    return (
      <div className="w-full h-full flex items-center justify-center bg-[#FAF8F5] text-neutral-400 font-sans text-xs">
        No Image
      </div>
    );
  }

  return (
    <div className="relative w-full h-full bg-[#FAF8F5]">
      {!loaded && (
        <div
          aria-hidden="true"
          className="absolute inset-0 bg-[#F3EFEA] animate-pulse"
        />
      )}
      <img
        src={src}
        alt={alt}
        loading={eager ? 'eager' : 'lazy'}
        decoding={eager ? 'sync' : 'async'}
        onLoad={() => setLoaded(true)}
        onError={() => {
          if (process.env.NODE_ENV !== 'production') {
            console.warn('[PLP Image] Failed to load:', src);
          }
          setFailed(true);
        }}
        className={`w-full h-full object-contain block transition-opacity duration-200 ${
          loaded ? 'opacity-100' : 'opacity-0'
        }`}
      />
    </div>
  );
};

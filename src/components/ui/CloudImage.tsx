'use client';

import React, { useState, useEffect } from 'react';
import { getOptimizedImageUrl, CloudinaryUrlOptions } from '@/lib/cloudinary';
import { ButterflyMotif } from '@/components/ui/Motifs';

export interface CloudImageProps extends React.ImgHTMLAttributes<HTMLImageElement> {
  src: string;
  alt: string;
  cloudinaryOptions?: number | CloudinaryUrlOptions;
  fallbackClassName?: string;
  fill?: boolean;
  priority?: boolean;
}

export function CloudImage({
  src,
  alt,
  cloudinaryOptions,
  className = '',
  fallbackClassName = '',
  fill = false,
  priority = false,
  onError,
  style,
  ...rest
}: CloudImageProps) {
  const [hasError, setHasError] = useState(false);

  useEffect(() => {
    setHasError(false);
  }, [src]);

  const resolvedSrc = src ? getOptimizedImageUrl(src, cloudinaryOptions) : '';
  const fillClass = fill ? 'absolute inset-0 w-full h-full' : '';

  if (!resolvedSrc || hasError) {
    return (
      <div
        role="img"
        aria-label={alt || 'The Girls Collections'}
        className={`flex items-center justify-center bg-[#FAF6EE] text-[#B8924A]/50 ${fillClass} ${fallbackClassName || className}`}
        style={style}
      >
        <ButterflyMotif className="w-8 h-8" />
      </div>
    );
  }

  return (
    <img
      src={resolvedSrc}
      alt={alt}
      loading={priority ? 'eager' : rest.loading || 'lazy'}
      className={`${fillClass} ${className}`.trim()}
      style={style}
      onError={(e) => {
        if (process.env.NODE_ENV !== 'production') {
          console.warn('[CloudImage] Failed to load image:', resolvedSrc);
        }
        setHasError(true);
        onError?.(e);
      }}
      {...rest}
    />
  );
}

export function ProductImage(props: CloudImageProps) {
  return <CloudImage cloudinaryOptions={props.cloudinaryOptions ?? 600} {...props} />;
}

'use client';

import React, { useState, useEffect } from 'react';
import { getOptimizedImageUrl, CloudinaryUrlOptions } from '@/lib/cloudinary';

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
  onLoad,
  style,
  ...rest
}: CloudImageProps) {
  const [retryCount, setRetryCount] = useState(0);
  const [hasError, setHasError] = useState(false);

  useEffect(() => {
    setRetryCount(0);
    setHasError(false);
  }, [src]);

  const baseSrc = src ? getOptimizedImageUrl(src, cloudinaryOptions) : '';
  const resolvedSrc =
    retryCount === 1 && baseSrc
      ? `${baseSrc}${baseSrc.includes('?') ? '&' : '?'}cb=1`
      : baseSrc;
  const fillClass = fill ? 'absolute inset-0 w-full h-full' : '';

  if (!resolvedSrc || hasError) {
    return (
      <div
        role="img"
        aria-label={alt || 'The Girls Collections'}
        className={`flex items-center justify-center bg-[#FAF6EE] text-[#6B6F85] text-xs ${fillClass} ${fallbackClassName || className}`}
        style={style}
      >
        The Girls Collections
      </div>
    );
  }

  return (
    <img
      src={resolvedSrc}
      alt={alt}
      loading={priority ? 'eager' : rest.loading || 'lazy'}
      decoding={priority ? 'sync' : 'async'}
      fetchPriority={priority ? 'high' : 'auto'}
      className={`${fillClass} ${className}`.trim()}
      style={style}
      onLoad={(e) => {
        onLoad?.(e);
      }}
      onError={(e) => {
        if (retryCount === 0) {
          setRetryCount(1);
          return;
        }
        setHasError(true);
        onError?.(e);
      }}
      {...rest}
    />
  );
}

export function ProductImage(props: CloudImageProps) {
  return <CloudImage cloudinaryOptions={600} {...props} />;
}

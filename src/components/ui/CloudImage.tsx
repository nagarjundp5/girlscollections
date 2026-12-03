'use client';

import React, { useState, useEffect } from 'react';
import { getOptimizedImageUrl, clBlur, CloudinaryUrlOptions } from '@/lib/cloudinary';
import { ArchLoader } from '@/components/ui/ArchLoader';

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
  const [loaded, setLoaded] = useState(false);
  const [hasError, setHasError] = useState(false);

  useEffect(() => {
    setLoaded(false);
    setHasError(false);
  }, [src]);

  const resolvedSrc = src ? getOptimizedImageUrl(src, cloudinaryOptions) : '';
  const isCloudinary = !!src && (!src.startsWith('/') && (!src.startsWith('http') || src.includes('res.cloudinary.com')));
  const isCardWidth = typeof cloudinaryOptions === 'number' && cloudinaryOptions <= 640;
  const srcSet = isCloudinary && isCardWidth
    ? `${getOptimizedImageUrl(src, 320)} 320w, ${getOptimizedImageUrl(src, 480)} 480w, ${getOptimizedImageUrl(src, 640)} 640w`
    : undefined;
  const blurUrl = isCloudinary ? clBlur(src) : undefined;
  const fillClass = fill ? 'absolute inset-0 w-full h-full' : '';

  if (!resolvedSrc || hasError) {
    return (
      <div
        role="img"
        aria-label={alt || 'The Girls Collections'}
        className={`flex items-center justify-center bg-[#FAF6EE] text-neutral-400 text-xs ${fillClass} ${fallbackClassName || className}`}
        style={style}
      >
        No Image
      </div>
    );
  }

  return (
    <div className={`relative overflow-hidden bg-[#FAF6EE] ${fillClass}`}>
      {!loaded && (
        <ArchLoader
          size={fill && !isCardWidth ? 'hero' : 'card'}
          blurDataUrl={blurUrl}
          className="absolute inset-0"
        />
      )}
      <img
        src={resolvedSrc}
        srcSet={srcSet}
        alt={alt}
        loading={priority ? 'eager' : rest.loading || 'lazy'}
        decoding={priority ? 'sync' : 'async'}
        fetchPriority={priority ? 'high' : 'auto'}
        className={`${fillClass} ${className} transition-opacity duration-[250ms] ${
          loaded ? 'opacity-100' : 'opacity-0'
        }`.trim()}
        style={style}
        onLoad={(e) => {
          setLoaded(true);
          onLoad?.(e);
        }}
        onError={(e) => {
          if (process.env.NODE_ENV !== 'production') {
            console.warn('[CloudImage] Failed to load image:', resolvedSrc);
          }
          setHasError(true);
          onError?.(e);
        }}
        {...rest}
      />
    </div>
  );
}

export function ProductImage(props: CloudImageProps) {
  return <CloudImage cloudinaryOptions={props.cloudinaryOptions ?? 400} {...props} />;
}

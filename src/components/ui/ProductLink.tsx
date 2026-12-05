'use client';

import React, { useCallback, useRef } from 'react';
import Link, { LinkProps } from 'next/link';
import { useRouter } from 'next/navigation';

interface ProductLinkProps extends Omit<LinkProps, 'prefetch'> {
  href: string;
  eagerPrefetch?: boolean;
  className?: string;
  children: React.ReactNode;
  style?: React.CSSProperties;
  'aria-label'?: string;
  title?: string;
}

export function ProductLink({
  href,
  eagerPrefetch = false,
  onPointerDown,
  onTouchStart,
  children,
  ...rest
}: ProductLinkProps & React.AnchorHTMLAttributes<HTMLAnchorElement>) {
  const router = useRouter();
  const prefetchedRef = useRef(false);

  const doPrefetch = useCallback(() => {
    if (prefetchedRef.current || !href) return;
    prefetchedRef.current = true;
    try {
      router.prefetch(href);
    } catch {}
  }, [router, href]);

  return (
    <Link
      href={href}
      prefetch={eagerPrefetch ? undefined : false}
      onPointerDown={(e) => {
        doPrefetch();
        onPointerDown?.(e);
      }}
      onTouchStart={(e) => {
        doPrefetch();
        onTouchStart?.(e);
      }}
      {...rest}
    >
      {children}
    </Link>
  );
}

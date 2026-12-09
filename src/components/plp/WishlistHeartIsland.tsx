'use client';

import React, { useState, useRef, useEffect } from 'react';
import { Heart } from 'lucide-react';
import { useShop } from '@/context/ShopContext';

interface WishlistHeartIslandProps {
  productId: string;
}

export const WishlistHeartIsland: React.FC<WishlistHeartIslandProps> = ({ productId }) => {
  const { toggleWishlist, isInWishlist } = useShop();
  const inWishlist = isInWishlist(productId);
  const [animState, setAnimState] = useState<'idle' | 'like' | 'unlike'>('idle');
  const [burstKey, setBurstKey] = useState(0);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, []);

  const handleClick = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();

    const nextLiked = !inWishlist;
    if (timerRef.current) clearTimeout(timerRef.current);

    if (nextLiked) {
      try {
        if (
          typeof window !== 'undefined' &&
          !window.matchMedia?.('(prefers-reduced-motion: reduce)').matches &&
          typeof navigator !== 'undefined' &&
          typeof navigator.vibrate === 'function'
        ) {
          navigator.vibrate(12);
        }
      } catch {}
      setBurstKey((k) => k + 1);
      setAnimState('like');
      timerRef.current = setTimeout(() => setAnimState('idle'), 620);
    } else {
      setAnimState('unlike');
      timerRef.current = setTimeout(() => setAnimState('idle'), 280);
    }

    toggleWishlist(productId);
  };

  return (
    <div className="absolute top-1.5 right-1.5 z-20 inline-flex items-center justify-center pointer-events-none">
      {animState === 'like' && (
        <span
          key={burstKey}
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 flex items-center justify-center z-30"
        >
          <span className="absolute inset-1 rounded-full border-2 border-[#D94F5C] animate-heart-ring-pulse" />
          <span className="wishlist-burst-dot b1" />
          <span className="wishlist-burst-dot b2" />
          <span className="wishlist-burst-dot b3" />
          <span className="wishlist-burst-dot b4" />
          <span className="wishlist-burst-dot b5" />
          <span className="wishlist-burst-dot b6" />
          <span className="wishlist-burst-dot b7" />
          <span className="wishlist-burst-dot b8" />
        </span>
      )}

      <button
        type="button"
        onClick={handleClick}
        aria-label={inWishlist ? 'Remove from Wishlist' : 'Add to Wishlist'}
        className="pointer-events-auto relative z-20 w-11 h-11 min-w-[44px] min-h-[44px] rounded-full flex items-center justify-center transition-transform duration-150 active:scale-90 cursor-pointer focus:outline-none touch-manipulation"
        style={{ WebkitTapHighlightColor: 'transparent' }}
      >
        <span className="w-9 h-9 rounded-full bg-white/95 hover:bg-white shadow-[0_2px_8px_rgba(0,0,0,0.12)] flex items-center justify-center">
          <Heart
            className={`w-4 h-4 transition-colors duration-200 ${
              inWishlist
                ? 'fill-[#D94F5C] text-[#D94F5C]'
                : 'text-[#1C1417] stroke-[1.75]'
            } ${
              animState === 'like'
                ? 'animate-heart-spring-pop'
                : animState === 'unlike'
                ? 'animate-heart-unlike'
                : ''
            }`}
          />
        </span>
      </button>
    </div>
  );
};


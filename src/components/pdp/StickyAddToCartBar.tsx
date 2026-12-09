'use client';

import React, { useState, useEffect } from 'react';
import { ShoppingBag, Heart } from 'lucide-react';
import { Product } from '@/data/shopData';
import { formatSizeLabel, isKidsGender } from '@/lib/formatSizeLabel';
import { clCard34 } from '@/lib/cloudinary';
import { useShop } from '@/context/ShopContext';
import { haptic } from '@/lib/haptics';
import { flyToBag, triggerAddToBagHaptic } from '@/lib/flyToBag';

interface StickyAddToCartBarProps {
  product: Product;
  selectedSize: string;
  activePrice: number;
  onAddToCart: () => void;
  onScrollToSize: () => void;
}

export const StickyAddToCartBar: React.FC<StickyAddToCartBarProps> = ({
  product,
  selectedSize,
  activePrice,
  onAddToCart,
  onScrollToSize,
}) => {
  const [isVisible, setIsVisible] = useState(false);
  const [addedFeedback, setAddedFeedback] = useState(false);
  const [heartAnim, setHeartAnim] = useState<'idle' | 'like' | 'unlike'>('idle');
  const [burstKey, setBurstKey] = useState(0);
  const { isInWishlist, toggleWishlist } = useShop();

  const isKids = isKidsGender((product as any).gender || product.target);
  const inWishlist = isInWishlist(product.id);
  const thumbRaw = product.images?.[0] || '';
  const thumbUrl = thumbRaw ? clCard34(thumbRaw) : '';

  useEffect(() => {
    const mainActionEl =
      document.getElementById('pdp-main-actions') ||
      document.getElementById('pdp-size-section');

    if (!mainActionEl || typeof IntersectionObserver === 'undefined') {
      const handleScroll = () => {
        const visible = window.scrollY > 450;
        setIsVisible(visible);
        window.dispatchEvent(new CustomEvent('tgc-pdp-sticky', { detail: { isVisible: visible } }));
      };
      window.addEventListener('scroll', handleScroll, { passive: true });
      return () => {
        window.removeEventListener('scroll', handleScroll);
        window.dispatchEvent(new CustomEvent('tgc-pdp-sticky', { detail: { isVisible: false } }));
      };
    }

    const observer = new IntersectionObserver(
      ([entry]) => {
        // Appears ONLY after the main size & Add to Bag section scrolls out of view above
        const visible = !entry.isIntersecting && entry.boundingClientRect.top < 0;
        setIsVisible(visible);
        window.dispatchEvent(new CustomEvent('tgc-pdp-sticky', { detail: { isVisible: visible } }));
      },
      { threshold: 0.05 }
    );

    observer.observe(mainActionEl);
    return () => {
      observer.disconnect();
      window.dispatchEvent(new CustomEvent('tgc-pdp-sticky', { detail: { isVisible: false } }));
    };
  }, []);

  const handleHeartClick = () => {
    const nextLiked = !inWishlist;
    if (nextLiked) {
      try {
        if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
          navigator.vibrate(12);
        }
      } catch {}
      setBurstKey((k) => k + 1);
      setHeartAnim('like');
      setTimeout(() => setHeartAnim('idle'), 620);
    } else {
      haptic('tap');
      setHeartAnim('unlike');
      setTimeout(() => setHeartAnim('idle'), 280);
    }
    toggleWishlist(product.id);
  };

  const handleStickyAdd = (e: React.MouseEvent<HTMLButtonElement>) => {
    if (!selectedSize) {
      onScrollToSize();
      return;
    }
    if (addedFeedback) return;
    triggerAddToBagHaptic();
    onAddToCart();
    setAddedFeedback(true);
    flyToBag({ sourceEl: e.currentTarget, imageUrl: thumbUrl });
    setTimeout(() => setAddedFeedback(false), 1200);
  };

  return (
    <div
      className="lg:hidden fixed z-[85] left-1/2 w-[92%] max-w-[520px] transition-[transform,opacity] duration-250 ease-out will-change-transform"
      style={{
        bottom: 'calc(12px + env(safe-area-inset-bottom, 0px))',
        transform: isVisible ? 'translate(-50%, 0)' : 'translate(-50%, 120%)',
        opacity: isVisible ? 1 : 0,
        pointerEvents: isVisible ? 'auto' : 'none',
      }}
      aria-hidden={!isVisible}
    >
      <div className="flex items-center justify-between gap-2.5 bg-[#FAF6F1] border border-[#E5CFCB] rounded-full px-2.5 py-2 shadow-[0_8px_28px_rgba(183,110,121,0.28)]">
        {/* Left: Circular Thumbnail + Price + Size/Pick age */}
        <div className="flex items-center gap-2.5 min-w-0 flex-1 pl-0.5">
          {thumbUrl ? (
            <img
              src={thumbUrl}
              alt={product.name}
              width={40}
              height={40}
              loading="lazy"
              className="w-10 h-10 rounded-full object-cover object-top border border-[#E5CFCB] shrink-0 bg-white"
            />
          ) : (
            <div className="w-10 h-10 rounded-full bg-[#F2E7E1] border border-[#E5CFCB] shrink-0" />
          )}

          <div className="min-w-0 leading-tight">
            <div className="text-sm font-bold text-[#1B2A4A] tabular-nums truncate">
              ₹{activePrice.toLocaleString('en-IN')}
            </div>
            <div className="text-[11px] font-medium text-[#6B6F85] truncate">
              {selectedSize
                ? `${isKids ? 'Age' : 'Size'}: ${formatSizeLabel(selectedSize, isKids)}`
                : isKids
                ? 'Pick age'
                : 'Pick size'}
            </div>
          </div>
        </div>

        {/* Right: Rose Add to Bag + Navy Circular Heart */}
        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={handleStickyAdd}
            aria-busy={addedFeedback}
            className={`relative overflow-hidden h-10 px-4 rounded-full bg-[#B76E79] hover:bg-[#A35D68] active:scale-[0.97] text-white font-sans text-xs font-semibold inline-flex items-center justify-center gap-1.5 shadow-xs transition-transform cursor-pointer whitespace-nowrap ${
              addedFeedback ? 'pointer-events-none' : ''
            }`}
          >
            {addedFeedback && (
              <span
                className="absolute inset-0 bg-gradient-to-r from-transparent via-[#F4E3DE]/45 to-transparent animate-rosegold-sweep pointer-events-none will-change-transform"
                aria-hidden="true"
              />
            )}
            {addedFeedback ? (
              <span className="relative z-10 inline-flex items-center gap-1.5">
                <svg
                  viewBox="0 0 24 24"
                  className="w-4 h-4 text-white fill-none stroke-current"
                  strokeWidth="2.8"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <path d="M5 13l4 4L19 7" className="animate-check-draw" />
                </svg>
                <span>Added</span>
              </span>
            ) : (
              <>
                <ShoppingBag className="w-3.5 h-3.5" />
                <span>Add to Bag</span>
              </>
            )}
          </button>

          <div className="relative inline-flex items-center justify-center shrink-0">
            {heartAnim === 'like' && (
              <span
                key={burstKey}
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 flex items-center justify-center z-30"
              >
                <span className="absolute inset-0 rounded-full border-2 border-[#E87A90] animate-heart-ring-pulse" />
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
              onClick={handleHeartClick}
              aria-label={inWishlist ? 'Remove from wishlist' : 'Add to wishlist'}
              className="relative z-20 w-11 h-11 min-w-[44px] min-h-[44px] rounded-full bg-[#1B2A4A] hover:bg-[#273B66] active:scale-90 text-white flex items-center justify-center transition-transform cursor-pointer shrink-0"
            >
              <Heart
                className={`w-4 h-4 transition-colors duration-200 ${
                  inWishlist ? 'fill-[#E87A90] text-[#E87A90]' : 'text-white'
                } ${
                  heartAnim === 'like'
                    ? 'animate-heart-spring-pop'
                    : heartAnim === 'unlike'
                    ? 'animate-heart-unlike'
                    : ''
                }`}
              />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

export default StickyAddToCartBar;

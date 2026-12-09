'use client';

import React, { useRef } from 'react';
import { Product } from '@/data/shopData';
import { formatCardSize, FormattedCardSize } from '@/lib/size-display';
import { WishlistHeartIsland } from './WishlistHeartIsland';
import { SizeBoxesIsland } from './SizeBoxesIsland';
import { PlpCardImage } from './PlpCardImage';
import { ProductLink } from '@/components/ui/ProductLink';

interface ProductCardProps {
  product: Product;
  index: number;
  priority?: boolean;
}

export const ProductCard: React.FC<ProductCardProps> = React.memo(({
  product,
  index,
  priority = false,
}) => {
  const isEager = priority || index < 8;
  const touchStartRef = useRef<{ x: number; y: number } | null>(null);
  const didSwipeRef = useRef(false);

  // Process images: up to 5 images for the mini carousel
  const productImages = (Array.isArray(product.images) && product.images.length > 0
    ? product.images
    : []
  ).filter((img) => typeof img === 'string' && img.trim() !== '').slice(0, 5);

  const primaryImgRaw = productImages[0] || '';
  const hasMultipleImages = productImages.length > 1;

  // Normalize sizes
  const rawSizes = Array.isArray(product.sizes) ? product.sizes : [];
  const formattedSizes: FormattedCardSize[] = rawSizes.map((s) =>
    formatCardSize(s, product.target)
  );

  // Price calculations
  const price = product.price;
  const originalPrice = product.originalPrice;
  const hasDiscount = originalPrice && originalPrice > price;
  const discountPercent = hasDiscount
    ? Math.round(((originalPrice - price) / originalPrice) * 100)
    : 0;

  // Check if multiple prices exist across sizes
  const pricesAcrossSizes = rawSizes
    .map((s: any) => (typeof s === 'object' ? s.price : undefined))
    .filter((p): p is number => typeof p === 'number' && p > 0);
  const isMultiPrice = new Set(pricesAcrossSizes).size > 1;

  const showNewBadge = product.isNew;

  return (
    <div
      data-product-card
      data-card-id={product.id}
      className="group relative flex flex-col w-full overflow-hidden bg-white p-0 m-0 select-none"
    >
      {/* Clickable Image Area with Mini Carousel (3:4 fixed frame) */}
      <div className="relative block w-full aspect-[3/4] overflow-hidden bg-[#FAF8F5]">
        {hasMultipleImages ? (
          /* CSS Scroll-Snap Mini Carousel */
          <div
            data-carousel-container
            onTouchStart={(e) => {
              const t = e.touches[0];
              touchStartRef.current = { x: t.clientX, y: t.clientY };
              didSwipeRef.current = false;
            }}
            onTouchMove={(e) => {
              if (!touchStartRef.current) return;
              const t = e.touches[0];
              if (Math.abs(t.clientX - touchStartRef.current.x) > 8) {
                didSwipeRef.current = true;
              }
            }}
            onTouchEnd={() => {
              touchStartRef.current = null;
            }}
            onTouchCancel={() => {
              touchStartRef.current = null;
              didSwipeRef.current = false;
            }}
            onClickCapture={(e) => {
              if (didSwipeRef.current) {
                e.preventDefault();
                e.stopPropagation();
                didSwipeRef.current = false;
              }
            }}
            className="w-full h-full flex overflow-x-auto snap-x snap-mandatory no-scrollbar select-none"
            style={{
              scrollSnapType: 'x mandatory',
              overscrollBehaviorX: 'contain',
              touchAction: 'pan-y pinch-zoom',
              WebkitOverflowScrolling: 'touch',
            }}
          >
            {productImages.map((imgRaw, imgIdx) => {
              return (
                <div
                  key={`${product.id}-slide-${imgIdx}-${imgRaw}`}
                  className="w-full h-full shrink-0 snap-start snap-always relative"
                >
                  <ProductLink
                    href={`/shop/${product.slug}`}
                    className="block w-full h-full relative"
                    draggable={false}
                    eagerPrefetch={index < 6}
                  >
                    <PlpCardImage
                      src={imgRaw}
                      fallbackSrc={productImages[imgIdx === 0 ? 1 : 0]}
                      alt={`${product.name} - View ${imgIdx + 1}`}
                      eager={imgIdx === 0 && isEager}
                    />
                  </ProductLink>
                </div>
              );
            })}
          </div>
        ) : primaryImgRaw ? (
          /* Single Image */
          <ProductLink
            href={`/shop/${product.slug}`}
            className="block w-full h-full relative"
            eagerPrefetch={index < 6}
          >
            <PlpCardImage
              src={primaryImgRaw}
              fallbackSrc={productImages[1]}
              alt={product.name}
              eager={isEager}
            />
          </ProductLink>
        ) : (
          <div className="w-full h-full flex items-center justify-center bg-[#FAF8F5] text-neutral-400 font-sans text-xs">
            No Image
          </div>
        )}

        {/* Dots Indicator Above the Size Row (no slide arrows) */}
        {hasMultipleImages && (
          <div
            data-carousel-dots
            className="absolute bottom-9 inset-x-0 z-20 flex justify-center items-center gap-1 pointer-events-none"
          >
            {productImages.map((_, i) => (
              <span
                key={i}
                data-dot-index={i}
                className={`h-1 rounded-full transition-all ${
                  i === 0 ? 'w-2.5 bg-white shadow-xs' : 'w-1 bg-white/60'
                }`}
              />
            ))}
          </div>
        )}

        {/* Top-Left: "New In" Tag (black background, white text 11px/500, square corners, fully visible) */}
        {showNewBadge && (
          <div className="absolute top-2 left-2 z-10 bg-black text-white text-[11px] font-medium font-sans uppercase tracking-[0.06em] px-2 py-1 leading-none pointer-events-none">
            New In
          </div>
        )}

        {/* Top-Right: Wishlist Heart (Client Island) */}
        <WishlistHeartIsland productId={product.id} />

        {/* Bottom of Image: Sizes Row (Mobile persistent, Desktop slide-up hover) */}
        <div className="absolute bottom-0 inset-x-0 z-10 sm:translate-y-full sm:opacity-0 sm:group-hover:translate-y-0 sm:group-hover:opacity-100 transition-all duration-200 ease-out">
          <SizeBoxesIsland slug={product.slug} sizes={formattedSizes} />
        </div>
      </div>

      {/* Text Info Under the Image (Left aligned, 12px padding) */}
      <ProductLink
        href={`/shop/${product.slug}`}
        className="block p-3 text-left"
        eagerPrefetch={index < 6}
      >
        {/* Product Title: UPPERCASE 13px (14px desktop), weight 400, dark #1C1417, 1 line with ellipsis */}
        <h3 className="font-sans text-[14px] font-semibold text-[#1A1E3A] line-clamp-2 min-h-[38px] leading-snug">
          {product.name}
        </h3>

        {/* Price Row: bold 15px dark, MRP struck grey, discount % in sale colour */}
        <div className="mt-1 flex items-baseline gap-1.5 flex-wrap">
          <span className="font-sans text-[15px] font-bold text-[#1C1417] leading-none">
            {isMultiPrice ? 'From ' : ''}₹{price.toLocaleString('en-IN')}
          </span>

          {hasDiscount && (
            <>
              <span className="font-sans text-[13px] text-neutral-400 line-through font-normal leading-none">
                ₹{originalPrice.toLocaleString('en-IN')}
              </span>
              <span className="font-sans text-[12px] font-semibold text-[#B91C1C] leading-none">
                ({discountPercent}% OFF)
              </span>
            </>
          )}
        </div>
      </ProductLink>
    </div>
  );
});

ProductCard.displayName = 'ProductCard';

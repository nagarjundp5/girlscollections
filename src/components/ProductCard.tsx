'use client';

import React, { useState, useEffect } from 'react';
import { Product } from '@/data/shopData';
import { useShop } from '@/context/ShopContext';
import { LuxuryHeartButton } from '@/components/LuxuryHeartButton';
import { clCard34 } from '@/lib/cloudinary';
import { formatSizeLabel } from '@/lib/formatSizeLabel';
import { ProductLink } from '@/components/ui/ProductLink';

interface ProductCardProps {
  product: Product;
  priorityImage?: boolean;
  variant?: 'rail' | 'grid';
  archShape?: boolean;
  index?: number;
}

function formatCategoryLabel(cat?: string): string {
  if (!cat) return '';
  return cat
    .replace(/[-_]+/g, ' ')
    .split(' ')
    .filter(Boolean)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase())
    .join(' ');
}

export const ProductCard: React.FC<ProductCardProps> = ({
  product,
  priorityImage = false,
  variant = 'grid',
  archShape = false,
  index = 99,
}) => {
  const { toggleWishlist, isInWishlist } = useShop();
  const [isHovered, setIsHovered] = useState(false);
  const [retryStep, setRetryStep] = useState<0 | 1 | 2 | 3>(0);

  const primaryRaw = product.images?.[0] || '';
  const secondaryRaw = product.images?.[1] || '';
  const isEager = priorityImage || index < 8;

  useEffect(() => {
    setRetryStep(0);
  }, [product.id, primaryRaw]);

  const inWishlist = isInWishlist(product.id);

  const handleWishlistClick = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    toggleWishlist(product.id);
  };

  const discountPercent = product.originalPrice
    ? Math.round(((product.originalPrice - product.price) / product.originalPrice) * 100)
    : 0;

  const tagText = product.isNew ? 'NEW IN' : product.isSale ? 'SALE' : null;
  const isSaleTag = product.isSale && !product.isNew;
  
  const rawSizes = Array.isArray(product.sizes) ? product.sizes : [];
  const productAny = product as any;
  const normalizedSizes: Array<{ size: string; inStock: boolean }> = rawSizes.map((s: any) => {
    if (typeof s === 'string') {
      const inStock = productAny.stock_quantity ? (Number(productAny.stock_quantity[s]) > 0) : true;
      return { size: s, inStock };
    }
    return { size: s?.size || String(s), inStock: s?.inStock ?? true };
  });
  const availableSizes = normalizedSizes.filter((s) => s.inStock);

  return (
    <div
      onMouseEnter={() => setIsHovered(true)}
      onMouseLeave={() => setIsHovered(false)}
      className={`group relative flex flex-col rounded-2xl overflow-hidden bg-white border border-[#EADFD6] shadow-[0_2px_10px_rgba(28,20,23,0.04)] select-none p-0 transition-opacity duration-300 ${
        variant === 'rail' ? 'w-full' : 'w-full'
      }`}
    >
      {/* 3:4 Uniform Card Image */}
      <div className="relative w-full aspect-[3/4] overflow-hidden block rounded-t-2xl bg-[#FAF8F5]">
        <ProductLink
          href={`/shop/${product.slug}`}
          eagerPrefetch={index < 6}
          className={`relative w-full h-full block overflow-hidden ${
            archShape ? 'arch-frame-sm arch-inner' : ''
          }`}
        >
          {/* Soft Animated Badge */}
          <div className="absolute top-2.5 left-2.5 z-10 flex flex-col gap-1">
            {tagText && (
              <span
                className={`px-2.5 py-0.5 text-[9.5px] sm:text-[10px] font-sans font-bold uppercase tracking-wider shadow-xs border border-zariGold/30 block rounded-full ${
                  isSaleTag ? 'bg-oxblood text-white' : 'bg-gold-gradient text-white'
                }`}
              >
                {tagText}
              </span>
            )}
            {discountPercent > 0 && (
              <span className="px-2 py-0.5 text-[9px] font-sans font-bold uppercase tracking-wider bg-roseGold/90 text-white rounded-full shadow-2xs border border-roseGold/30 animate-pulse">
                {discountPercent}% OFF
              </span>
            )}
          </div>

          {/* Wishlist Heart Icon Button (Top-Right) */}
          <div className="absolute top-2 right-2 z-20">
            <LuxuryHeartButton
              isLiked={inWishlist}
              onToggle={handleWishlistClick}
              size="md"
            />
          </div>

          {/* Primary Image */}
          {primaryRaw && retryStep < 3 && !(retryStep === 2 && !secondaryRaw) ? (
            <>
              <img
                src={
                  retryStep === 1
                    ? `${clCard34(primaryRaw)}${clCard34(primaryRaw).includes('?') ? '&' : '?'}cb=1`
                    : retryStep === 2 && secondaryRaw
                    ? clCard34(secondaryRaw)
                    : clCard34(primaryRaw)
                }
                alt={product.name}
                loading={isEager ? 'eager' : 'lazy'}
                decoding={isEager ? 'sync' : 'async'}
                fetchPriority={isEager ? 'high' : 'auto'}
                onError={() => {
                  setRetryStep((prev) => {
                    if (prev === 0) return 1;
                    if (prev === 1) return secondaryRaw ? 2 : 3;
                    return 3;
                  });
                }}
                className="w-full h-full object-cover block rounded-t-2xl"
              />

              {/* Hover Crossfade Image — only mount when hovered to save mobile payload */}
              {secondaryRaw && isHovered && retryStep === 0 && (
                <img
                  src={clCard34(secondaryRaw)}
                  alt={`${product.name} hover view`}
                  loading="lazy"
                  decoding="async"
                  className="hidden md:block w-full h-full object-cover absolute inset-0 rounded-t-2xl"
                />
              )}
            </>
          ) : (
            <div className="w-full h-full bg-[#FAF6EE] flex flex-col items-center justify-center p-4 text-center text-[#1A1E3A]">
              <span className="text-xs font-medium text-[#6B6F85]">{formatCategoryLabel(product.category)}</span>
              <p className="text-sm font-sans font-semibold text-[#1A1E3A] mt-1">{product.name}</p>
            </div>
          )}
        </ProductLink>
      </div>

      {/* Product Details Section */}
      <div className="p-3 flex flex-col text-left shrink-0">
        
        {/* Uniform Size Chips Row */}
        {availableSizes.length > 0 && (
          <div className="flex items-center gap-1.5 flex-wrap mb-2">
            {availableSizes.slice(0, 3).map((s) => (
              <span
                key={s.size}
                className="text-[11px] font-sans font-semibold text-[#1A1E3A]/80 bg-[#FBF8F4] border border-[#EADFD6] px-2 py-0.5 rounded-full transition-colors duration-200"
              >
                {formatSizeLabel(s.size)}
              </span>
            ))}
            {availableSizes.length > 3 && (
              <span className="text-[11px] font-sans text-[#6B6F85] font-semibold">
                +{availableSizes.length - 3}
              </span>
            )}
          </div>
        )}

        {/* Title */}
        <ProductLink href={`/shop/${product.slug}`} eagerPrefetch={index < 6}>
          <h3 className="text-sm sm:text-base font-sans font-semibold text-[#1A1E3A] group-hover:text-[#D94F7E] transition-colors leading-snug line-clamp-2 min-h-[40px]">
            {product.name}
          </h3>
        </ProductLink>

        {/* Pricing */}
        <div className="mt-1.5 flex items-baseline gap-2.5">
          <span className="text-base sm:text-[19px] font-sans font-extrabold text-zariGold font-tnum">
            {(product as any).has_different_prices ? 'From ' : ''}₹{product.price.toLocaleString('en-IN')}
          </span>
          {product.originalPrice && (
            <span className="text-xs sm:text-sm font-sans text-inkNavy/40 line-through font-normal font-tnum">
              ₹{product.originalPrice.toLocaleString('en-IN')}
            </span>
          )}
        </div>
      </div>
    </div>
  );
};

export default ProductCard;

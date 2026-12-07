'use client';

import React, { useState, useMemo } from 'react';
import Link from 'next/link';
import { ChevronRight } from 'lucide-react';
import { Product } from '@/data/shopData';
import dynamic from 'next/dynamic';
import { ProductGallery } from '@/components/pdp/ProductGallery';
import { ProductInfo } from '@/components/pdp/ProductInfo';
const StickyAddToCartBar = dynamic(
  () => import('@/components/pdp/StickyAddToCartBar').then((m) => m.StickyAddToCartBar),
  { ssr: false }
);
import { ProductCard } from '@/components/ProductCard';
import { useShop } from '@/context/ShopContext';
import { ButterflyMotif } from '@/components/ui/Motifs';
import { haptic } from '@/lib/haptics';

interface PDPClientViewProps {
  product: Product;
  relatedProducts: Product[];
}

function toTitleCase(str: string): string {
  if (!str) return '';
  return str
    .replace(/[-_]+/g, ' ')
    .split(' ')
    .filter(Boolean)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase())
    .join(' ');
}

export function PDPClientView({ product, relatedProducts }: PDPClientViewProps) {
  const { addToCart, isInWishlist, toggleWishlist } = useShop();
  const [selectedSize, setSelectedSize] = useState<string>('');
  const [selectedVariantIdx, setSelectedVariantIdx] = useState<number>(0);

  const variants = useMemo(
    () => (Array.isArray(product.variants) && product.variants.length > 0 ? product.variants : []),
    [product.variants]
  );

  const selectedVariant = variants[selectedVariantIdx] || null;

  // Clear selectedSize if switching colours makes that size out of stock
  React.useEffect(() => {
    if (!selectedSize || !selectedVariant) return;
    const vStock = selectedVariant.stock_quantity || {};
    if (vStock[selectedSize] !== undefined && Number(vStock[selectedSize]) <= 0) {
      setSelectedSize('');
    }
  }, [selectedVariantIdx, selectedVariant, selectedSize]);

  // Swap gallery to ONLY the selected colour's images when that colour has images
  const galleryImages = useMemo(() => {
    if (selectedVariant && Array.isArray(selectedVariant.images) && selectedVariant.images.length > 0) {
      return selectedVariant.images;
    }
    return product.images;
  }, [selectedVariant, product.images]);

  // Overlay variant stock onto product sizes when a colour variant is active
  const effectiveProduct = useMemo(() => {
    if (!selectedVariant) return product;
    const vStock = selectedVariant.stock_quantity || {};
    const updatedSizes = (product.sizes as any[]).map((s) => {
      const szKey = typeof s === 'string' ? s : s.size;
      const hasOverride = vStock[szKey] !== undefined;
      const stockNum = hasOverride ? Number(vStock[szKey]) : (typeof s === 'object' ? s.stock : undefined);
      if (typeof s === 'string') {
        return { size: s, stock: stockNum, inStock: stockNum !== undefined ? stockNum > 0 : true };
      }
      return { ...s, stock: stockNum, inStock: stockNum !== undefined ? stockNum > 0 : s.inStock };
    });
    return {
      ...product,
      images: galleryImages,
      sizes: updatedSizes,
    };
  }, [product, selectedVariant, galleryImages]);

  // Determine current active price based on selected size or variant price_override
  const currentSizeObj = useMemo(() => {
    if (!Array.isArray(effectiveProduct.sizes) || !selectedSize) return undefined;
    return (effectiveProduct.sizes as any[]).find((s) =>
      typeof s === 'string' ? s === selectedSize : s.size === selectedSize
    );
  }, [effectiveProduct.sizes, selectedSize]);

  const variantPriceRupees = selectedVariant?.price_override
    ? (selectedVariant.price_override > 10000
      ? Math.round(selectedVariant.price_override / 100)
      : selectedVariant.price_override)
    : null;

  const activePrice =
    variantPriceRupees ||
    (currentSizeObj && typeof currentSizeObj === 'object' && currentSizeObj.price
      ? currentSizeObj.price
      : product.price);

  const scrollToSize = () => {
    const el = document.getElementById('pdp-size-section');
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      el.classList.add('ring-2', 'ring-[#B76E79]', 'animate-pulse');
      setTimeout(() => el.classList.remove('ring-2', 'ring-[#B76E79]', 'animate-pulse'), 1100);
    }
    haptic('tap');
  };

  const handleStickyAddToCart = () => {
    if (!selectedSize) {
      scrollToSize();
      return;
    }
    const defaultColor = selectedVariant?.colour_name || product.colors?.[0]?.name || 'Standard';
    addToCart(effectiveProduct, selectedSize, defaultColor, 1);
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new Event('tgc-cart-bounce'));
    }
    haptic('tap');
  };

  const handleShare = async () => {
    const shareData = {
      title: product.name,
      text: `Check out ${product.name} on The Girls Collections`,
      url: typeof window !== 'undefined' ? window.location.href : '',
    };
    if (typeof navigator !== 'undefined' && navigator.share && navigator.canShare && navigator.canShare(shareData)) {
      try {
        await navigator.share(shareData);
        haptic('tap');
      } catch {
        // User cancelled or share dismissed
      }
    } else if (typeof navigator !== 'undefined' && navigator.clipboard) {
      try {
        await navigator.clipboard.writeText(window.location.href);
        haptic('success');
      } catch {
        // Fallback ignored
      }
    }
  };

  const categoryLabel = toTitleCase(product.subcategory || product.category);

  return (
    <div
      data-theme={product.target === 'kids' ? 'kids' : 'women'}
      className="min-h-screen bg-[var(--bg)] text-[var(--ink)] font-sans"
    >
      {/* ── Breadcrumb Navigation ── */}
      <nav
        aria-label="Breadcrumb"
        className="w-full border-b border-[var(--line)] bg-[var(--bg)]/90 backdrop-blur-xs py-2.5 px-4 sm:px-6 lg:px-8 text-xs font-sans text-[var(--muted)]"
      >
        <div className="max-w-[1200px] mx-auto flex items-center space-x-1.5 truncate">
          <Link href="/" className="hover:text-[var(--ink)] transition-colors shrink-0">
            Home
          </Link>
          <ChevronRight className="w-3.5 h-3.5 text-[var(--muted)]/60 shrink-0" />
          <Link
            href={`/shop?target=${product.target || 'women'}`}
            className="hover:text-[var(--ink)] transition-colors shrink-0"
          >
            {product.target === 'kids' ? 'Kids' : 'Women'}
          </Link>
          <ChevronRight className="w-3.5 h-3.5 text-[var(--muted)]/60 shrink-0" />
          <Link
            href={`/shop?category=${encodeURIComponent(product.category)}`}
            className="hover:text-[var(--ink)] transition-colors shrink-0"
          >
            {categoryLabel}
          </Link>
          <ChevronRight className="w-3.5 h-3.5 text-[var(--muted)]/60 shrink-0" />
          <span className="text-[var(--ink)] font-semibold truncate">{product.name}</span>
        </div>
      </nav>

      {/* ── Main Product Display Section (Desktop 2-Col, Max 1200px) ── */}
      <section className="max-w-[1200px] mx-auto px-4 sm:px-6 lg:px-8 py-4 sm:py-8">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-start">
          {/* Left Column: Gallery (7 Cols Desktop, Sticky) */}
          <div className="lg:col-span-7 w-full lg:sticky lg:top-24">
            <ProductGallery
              key={selectedVariant?.id || selectedVariant?.colour_name || 'default'}
              images={galleryImages}
              productName={product.name}
              productId={product.id}
              inWishlist={isInWishlist(product.id)}
              onToggleWishlist={(e) => {
                e.stopPropagation();
                toggleWishlist(product.id);
              }}
              onShare={handleShare}
            />
          </div>

          {/* Right Column: Information, Pricing, Size, Actions (5 Cols Desktop) */}
          <div className="lg:col-span-5 w-full">
            <ProductInfo
              product={effectiveProduct}
              selectedSize={selectedSize}
              onSizeChange={setSelectedSize}
              activePrice={activePrice}
              selectedVariantIdx={selectedVariantIdx}
              onVariantChange={setSelectedVariantIdx}
            />
          </div>
        </div>
      </section>

      {/* ── Curated Recommendations ── */}
      {relatedProducts && relatedProducts.length >= 2 && (
        <section className="border-t border-[var(--line)] bg-white py-12 sm:py-16">
          <div className="max-w-[1200px] mx-auto px-4 sm:px-6 lg:px-8 space-y-8">
            <div className="text-center space-y-2">
              <div className="flex justify-center mb-1">
                <ButterflyMotif className="w-6 h-6 text-[var(--gold)]" />
              </div>
              <p className="text-xs font-semibold text-[var(--gold)] tracking-wide">
                Complete your ensemble
              </p>
              <h2 className="text-2xl sm:text-3xl font-serif font-semibold text-[var(--ink)]">
                You may also like
              </h2>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-4 sm:gap-6">
              {relatedProducts.slice(0, 4).map((p) => (
                <ProductCard key={p.id} product={p} />
              ))}
            </div>
          </div>
        </section>
      )}

      {/* ── Mobile Sticky Add to Bag Bar ── */}
      <StickyAddToCartBar
        product={product}
        selectedSize={selectedSize}
        activePrice={activePrice}
        onAddToCart={handleStickyAddToCart}
        onScrollToSize={scrollToSize}
      />
    </div>
  );
}

export default PDPClientView;

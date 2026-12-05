import Link from 'next/link';
import Image from 'next/image';
import { Product } from '@/types';
import { ProductImage } from '@/components/ui/CloudImage';

function getTotalStock(product: Product): number {
  return product.sizes
    ? product.sizes.reduce((acc, s) => acc + (product.stock_quantity?.[s] || 0), 0)
    : 0;
}

/**
 * EditProductCard — pure Server Component.
 * Renders a product card with lazy-loaded images and stock badge.
 * No client JS cost at all.
 */
export default function EditProductCard({
  product,
  isHeroMobile,
}: {
  product: Product;
  isHeroMobile?: boolean;
}) {
  const images = product.images || [];
  const primaryImage = images[0] || '';
  const secondaryImage = images[1] || '';
  const hasSecond = Boolean(secondaryImage);
  const totalStock = getTotalStock(product);
  const showLowStock = totalStock > 0 && totalStock < 5;

  return (
    <Link
      href={`/shop/${product.slug}`}
      prefetch={false}
      className="group flex flex-col bg-transparent w-full text-left"
      aria-label={`View ${product.name} — ₹${(product.price / 100).toLocaleString('en-IN')}`}
    >
      <div className="relative overflow-hidden rounded-sm bg-[#FAF8F5] aspect-[4/5] w-full border border-zinc-200/60 group-hover:border-zinc-400 transition-colors duration-300">
        {/* Primary image */}
        <ProductImage
          src={primaryImage}
          alt={product.name}
          fill
          cloudinaryOptions={isHeroMobile ? 800 : 500}
          sizes={isHeroMobile ? '(max-width: 768px) 100vw, 25vw' : '(max-width: 768px) 50vw, 25vw'}
          className="object-contain transition-transform duration-500 group-hover:scale-[1.03]"
          loading="lazy"
        />
        {/* Secondary image — hover swap on desktop */}
        {hasSecond && (
          <ProductImage
            src={secondaryImage}
            alt={`${product.name} alternate view`}
            fill
            cloudinaryOptions={isHeroMobile ? 800 : 500}
            sizes={isHeroMobile ? '(max-width: 768px) 100vw, 25vw' : '(max-width: 768px) 50vw, 25vw'}
            loading="lazy"
            className="object-contain absolute inset-0 transition-opacity duration-300 hover-swap-image"
            style={{ opacity: 0 }}
          />
        )}

        {/* Low Stock Scarcity Pill */}
        {showLowStock && (
          <div className="absolute top-2 left-2 z-10 pointer-events-none">
            <span className="inline-flex items-center gap-1 bg-black/95 text-rose-300 border border-rose-500/80 backdrop-blur-md px-2 py-0.5 rounded-full text-[8px] sm:text-[9px] font-mono font-black tracking-wider uppercase whitespace-nowrap shadow-xl">
              <span className="w-1.5 h-1.5 rounded-full bg-rose-500 animate-pulse shrink-0" />
              <span>{totalStock} LEFT</span>
            </span>
          </div>
        )}

        {/* Bottom subtle gradient */}
        <div className="absolute inset-0 bg-gradient-to-t from-black/40 via-transparent to-transparent pointer-events-none" />
      </div>

      {/* Details */}
      <div className="pt-2.5 pb-1 flex flex-col space-y-0.5 text-left">
        <h3 className="text-xs font-medium text-white/90 uppercase tracking-wide truncate group-hover:text-white transition-colors duration-200">
          {product.name}
        </h3>
        <div className="flex items-baseline font-mono pt-0.5">
          <span className="text-sm font-black text-white tracking-tight">
            {(product as any).has_different_prices ? 'From ' : ''}₹{(product.price / 100).toLocaleString('en-IN', { minimumFractionDigits: 0 })}
          </span>
        </div>
      </div>
    </Link>
  );
}

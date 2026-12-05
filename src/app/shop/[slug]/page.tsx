import React, { cache } from 'react';
import { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { dbService } from '@/lib/db';
import { Product as ShopProduct } from '@/data/shopData';
import { getSiteUrl } from '@/lib/getSiteUrl';
import { cl } from '@/lib/cloudinary';
import { PDPClientView } from './PDPClientView';

export const revalidate = 300; // ISR revalidation (5 min, purged by admin write hooks)
export const dynamicParams = true;

export async function generateStaticParams() {
  try {
    const { dbHttp } = await import('@/db');
    const schema = await import('@/db/schema');
    const { eq } = await import('drizzle-orm');
    const rows = await dbHttp
      .select({ slug: schema.products.slug })
      .from(schema.products)
      .where(eq(schema.products.is_active, true));
    return rows.map((r: { slug: string }) => ({ slug: r.slug }));
  } catch {
    return [];
  }
}

interface PDPPageProps {
  params: {
    slug: string;
  };
}

function formatDbProductToShopProduct(p: any): ShopProduct {
  const priceRupees = p.price > 10000 ? Math.round(p.price / 100) : p.price;
  const originalPriceRupees = p.compare_price
    ? (p.compare_price > 10000 ? Math.round(p.compare_price / 100) : p.compare_price)
    : undefined;

  let sizesList: any[] = [];
  if (p.product_sizes && Array.isArray(p.product_sizes) && p.product_sizes.length > 0) {
    sizesList = p.product_sizes
      .filter((s: any) => s.is_active !== false)
      .map((s: any) => {
        const pRup = s.price > 100000 ? Math.round(s.price / 100) : s.price;
        const mrpRup = s.mrp ? (s.mrp > 100000 ? Math.round(s.mrp / 100) : s.mrp) : undefined;
        const stockNum = Number(s.stock ?? 0);
        return {
          size: s.size_key,
          price: pRup,
          originalPrice: mrpRup,
          stock: stockNum,
          inStock: stockNum > 0,
        };
      });
  } else if (Array.isArray(p.sizes)) {
    const stockMap = p.stock_quantity && typeof p.stock_quantity === 'object' ? p.stock_quantity : null;
    sizesList = p.sizes.map((s: any) => {
      if (typeof s === 'string') {
        const stockNum = stockMap && stockMap[s] !== undefined ? Number(stockMap[s]) : undefined;
        return { size: s, stock: stockNum, inStock: stockNum !== undefined ? stockNum > 0 : true };
      }
      const stockNum = s.stock !== undefined ? Number(s.stock) : (stockMap && stockMap[s.size] !== undefined ? Number(stockMap[s.size]) : undefined);
      return { ...s, stock: stockNum, inStock: stockNum !== undefined ? stockNum > 0 : (s.inStock ?? true) };
    });
  } else if (p.stock_quantity && typeof p.stock_quantity === 'object') {
    sizesList = Object.entries(p.stock_quantity).map(([size, qty]) => {
      const stockNum = Number(qty ?? 0);
      return {
        size,
        stock: stockNum,
        inStock: stockNum > 0,
      };
    });
  }

  if (sizesList.length === 0) {
    sizesList = [
      { size: 'XS', inStock: true },
      { size: 'S', inStock: true },
      { size: 'M', inStock: true },
      { size: 'L', inStock: true },
      { size: 'XL', inStock: true },
    ];
  }

  const cat = (p.category || '').toLowerCase();
  const isKids = p.gender === 'kids' || cat.includes('kids') || cat.includes('children') || cat.includes('frock');

  const variantsList = Array.isArray(p.variants) && p.variants.length > 0
    ? p.variants.map((v: any) => ({
        id: v.id,
        colour_name: v.colour_name,
        colour_hex: v.colour_hex || '#B8924A',
        images: Array.isArray(v.images) ? v.images : [],
        sizes: Array.isArray(v.sizes) ? v.sizes : [],
        stock_quantity: v.stock_quantity || {},
        price_override: v.price_override ?? null,
      }))
    : undefined;

  const fallbackImages = Array.isArray(p.images) && p.images.length > 0
    ? p.images
    : (variantsList?.[0]?.images || []);

  const colorsList = variantsList && variantsList.length > 0
    ? variantsList.map((v: any) => ({ name: v.colour_name, hex: v.colour_hex || '#B8924A' }))
    : (Array.isArray(p.colours) && p.colours.length > 0
      ? p.colours.map((c: string) => ({ name: c, hex: '#B8924A' }))
      : [{ name: 'Standard', hex: '#C9A66B' }]);

  return {
    id: p.id,
    slug: p.slug,
    name: p.name,
    category: p.category || 'ethnic-wear',
    target: isKids ? 'kids' : 'women',
    subcategory: p.subcategory || p.category || '',
    occasion: p.occasion || 'Festive',
    price: priceRupees,
    originalPrice: originalPriceRupees,
    isNew: true,
    isBestSeller: !!p.is_featured,
    isSale: !!originalPriceRupees,
    images: fallbackImages,
    sizes: sizesList,
    colors: colorsList,
    variants: variantsList,
    fabric: p.fabric || p.description || 'Premium Ethnic Wear',
    style_silhouette: p.style_silhouette || undefined,
    work_type: p.work_type || undefined,
    sleeve: p.sleeve || undefined,
    neckline: p.neckline || undefined,
    length_type: p.length_type || undefined,
    set_type: p.set_type || undefined,
    description: p.description || '',
    careInstructions: p.care_instructions ? [p.care_instructions] : ['Dry Clean Only', 'Store in Cotton Garment Bag'],
  };
}

// React cache ensures only 1 DB fetch between generateMetadata and Page execution
const getCachedProduct = cache(async (slug: string): Promise<ShopProduct | null> => {
  try {
    const raw = await dbService.getProductBySlug(slug);
    if (!raw) return null;
    return formatDbProductToShopProduct(raw);
  } catch (err) {
    console.error(`[PDP] Error fetching product "${slug}":`, err);
    return null;
  }
});

export async function generateMetadata({ params }: PDPPageProps): Promise<Metadata> {
  const product = await getCachedProduct(params.slug);
  const siteUrl = getSiteUrl();
  const canonicalUrl = `${siteUrl}/shop/${params.slug}`;

  if (!product) {
    return {
      title: 'Product Not Found | The Girls Collections',
      description: 'The requested product could not be found.',
    };
  }

  const rawImage = product.images?.[0] || '/logo.png';
  const ogImageUrl = rawImage.startsWith('http')
    ? cl(rawImage, { w: 1200, h: 630, crop: 'fill', q: 'auto:good' })
    : `${siteUrl}${rawImage}`;

  const priceFormatted = `₹${product.price.toLocaleString('en-IN')}`;
  const title = `${product.name} | The Girls Collections`;
  const description =
    product.description ||
    `Shop ${product.name} in handcrafted luxury ethnic wear. Available now for ${priceFormatted} with Pan-India delivery.`;

  return {
    title,
    description,
    alternates: {
      canonical: canonicalUrl,
    },
    openGraph: {
      title,
      description,
      url: canonicalUrl,
      siteName: 'The Girls Collections',
      images: [
        {
          url: ogImageUrl,
          width: 1200,
          height: 630,
          alt: product.name,
        },
      ],
      type: 'website',
    },
    twitter: {
      card: 'summary_large_image',
      title,
      description,
      images: [ogImageUrl],
    },
  };
}

export default async function ProductDetailPage({ params }: PDPPageProps) {
  const product = await getCachedProduct(params.slug);

  if (!product) {
    notFound();
  }

  let relatedProducts: ShopProduct[] = [];
  try {
    const { resolveItemDepartment } = await import('@/lib/division');
    const dept = resolveItemDepartment(product);
    // Use parameterized cached query (card fields only, same department & category, LIMIT 4)
    const relatedRaw = await dbService.getRelatedProducts(product.category, product.id, 4, dept);
    relatedProducts = (relatedRaw || [])
      .map(formatDbProductToShopProduct)
      .filter((p) => p.id !== product.id);
  } catch {}

  return (
    <PDPClientView product={product} relatedProducts={relatedProducts} />
  );
}

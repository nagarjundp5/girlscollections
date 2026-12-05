import { NextResponse } from 'next/server';
import { unstable_cache } from 'next/cache';
import { dbHttp } from '@/db';
import * as schema from '@/db/schema';
import { and, asc, desc, eq, inArray, notInArray, sql } from 'drizzle-orm';
import { rateLimitPublicCatalogue } from '@/lib/rateLimit';

export const runtime = 'nodejs';
export const revalidate = 60;

async function fetchRecommendedRaw(division: 'women' | 'kids', excludeIds: string[]) {
  const divisionFilter =
    division === 'kids'
      ? sql`(lower(coalesce(${schema.products.gender}, '')) IN ('kids', 'girls', 'boys', 'children') OR lower(coalesce(${schema.products.category}, '')) LIKE '%kid%' OR lower(coalesce(${schema.products.category}, '')) LIKE '%frock%' OR lower(coalesce(${schema.products.category}, '')) LIKE '%pattu%')`
      : sql`(lower(coalesce(${schema.products.gender}, '')) IN ('women', 'ladies', 'womens') OR (coalesce(${schema.products.gender}, '') = '' AND lower(coalesce(${schema.products.category}, '')) NOT LIKE '%kid%' AND lower(coalesce(${schema.products.category}, '')) NOT LIKE '%girl%' AND lower(coalesce(${schema.products.category}, '')) NOT LIKE '%boy%' AND lower(coalesce(${schema.products.category}, '')) NOT LIKE '%frock%' AND lower(coalesce(${schema.products.category}, '')) NOT LIKE '%pattu%' AND lower(coalesce(${schema.products.name}, '')) NOT LIKE '%kid%' AND lower(coalesce(${schema.products.name}, '')) NOT LIKE '%girl%'))`;

  const whereConditions = [eq(schema.products.is_active, true), divisionFilter];
  if (excludeIds.length > 0) {
    whereConditions.push(notInArray(schema.products.id, excludeIds));
  }

  const rows = await dbHttp
    .select({
      id: schema.products.id,
      name: schema.products.name,
      slug: schema.products.slug,
      price: schema.products.price,
      compare_price: schema.products.compare_price,
      category: schema.products.category,
      gender: schema.products.gender,
      sizes: schema.products.sizes,
      stock_quantity: schema.products.stock_quantity,
      is_featured: schema.products.is_featured,
      is_best_seller: schema.products.is_best_seller,
      is_new_arrival: schema.products.is_new_arrival,
      created_at: schema.products.created_at,
      images: schema.products.images,
    })
    .from(schema.products)
    .where(and(...whereConditions))
    .orderBy(desc(schema.products.is_featured), desc(schema.products.units_sold), desc(schema.products.created_at))
    .limit(12);

  const missingImgIds = rows
    .filter((r: any) => !Array.isArray(r.images) || r.images.filter(Boolean).length === 0)
    .map((r: any) => r.id);

  const fallbackImgMap = new Map<string, string[]>();
  if (missingImgIds.length > 0) {
    const piRows = await dbHttp
      .select({
        product_id: schema.productImages.product_id,
        image_url: schema.productImages.image_url,
      })
      .from(schema.productImages)
      .where(inArray(schema.productImages.product_id, missingImgIds))
      .orderBy(asc(schema.productImages.sort_order));

    for (const pi of piRows) {
      if (!pi.image_url) continue;
      const list = fallbackImgMap.get(pi.product_id) || [];
      if (list.length < 2) {
        list.push(pi.image_url);
        fallbackImgMap.set(pi.product_id, list);
      }
    }
  }

  return rows
    .map((p: any) => {
      const stockMap = p.stock_quantity && typeof p.stock_quantity === 'object' ? p.stock_quantity : {};
      const stockKeys = Object.keys(stockMap);
      const inStock = stockKeys.length === 0 || Object.values(stockMap).some((q: any) => Number(q) > 0);
      if (!inStock) return null;

      const rawImgs = Array.isArray(p.images) ? p.images.filter(Boolean) : [];
      const finalImgs = rawImgs.length > 0 ? rawImgs.slice(0, 2) : (fallbackImgMap.get(p.id) || []);
      if (finalImgs.length === 0) return null;

      const priceRupees = p.price > 10000 ? Math.round(p.price / 100) : p.price;
      const originalPriceRupees = p.compare_price
        ? p.compare_price > 10000
          ? Math.round(p.compare_price / 100)
          : p.compare_price
        : undefined;

      return {
        id: p.id,
        name: p.name,
        slug: p.slug,
        price: priceRupees,
        originalPrice: originalPriceRupees,
        compare_price: originalPriceRupees,
        images: finalImgs,
        sizes: Array.isArray(p.sizes) ? p.sizes : [],
        stock_quantity: stockMap,
        colors: [],
        category: p.category,
        gender: p.gender,
        target: division,
        isNew: p.is_new_arrival ?? true,
        isBestSeller: p.is_best_seller ?? p.is_featured,
        isSale: !!originalPriceRupees,
      };
    })
    .filter(Boolean)
    .slice(0, 6);
}

export async function GET(request: Request) {
  try {
    const ip =
      request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ||
      request.headers.get('x-real-ip') ||
      '127.0.0.1';
    const limitResult = await rateLimitPublicCatalogue(ip);
    if (!limitResult.success) {
      return NextResponse.json(
        { error: 'Too many requests' },
        { status: 429, headers: { 'Retry-After': String(limitResult.reset || 60) } }
      );
    }

    const { searchParams } = new URL(request.url);
    const rawDiv = (searchParams.get('division') || 'women').trim().toLowerCase();
    const division: 'women' | 'kids' = rawDiv === 'kids' ? 'kids' : 'women';

    const excludeIdsRaw = searchParams.get('excludeIds') || '';
    const excludeIds = excludeIdsRaw
      .split(',')
      .map((s) => s.trim())
      .filter((s) => /^[0-9a-f-]{36}$/i.test(s))
      .slice(0, 30)
      .sort();

    const getCachedRecommended = unstable_cache(
      () => fetchRecommendedRaw(division, excludeIds),
      ['recommended-products-v1', division, excludeIds.join(',')],
      { revalidate: 60, tags: ['products', 'plp'] }
    );

    const recommended = await getCachedRecommended();

    return NextResponse.json(
      { products: recommended },
      {
        headers: {
          'Cache-Control': 'public, s-maxage=30, stale-while-revalidate=60',
          'X-Content-Type-Options': 'nosniff',
        },
      }
    );
  } catch (error) {
    console.error('Recommended products GET API Error:', error);
    return NextResponse.json({ error: 'Failed to fetch recommended products' }, { status: 500 });
  }
}

import { NextResponse } from 'next/server';
import { db } from '@/db';
import * as schema from '@/db/schema';
import { eq } from 'drizzle-orm';
import { SizeEnum } from '@/lib/validations';
import { normalizeSize } from '@/lib/normalizeSize';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  try {
    const ip =
      request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ||
      request.headers.get('x-real-ip') ||
      '127.0.0.1';
    const { rateLimitCheckoutFlow } = await import('@/lib/rateLimit');
    const limitResult = await rateLimitCheckoutFlow(ip);
    if (!limitResult.success) {
      return NextResponse.json(
        { error: 'Too many stock check requests' },
        { status: 429, headers: { 'Retry-After': String(limitResult.reset || 60) } }
      );
    }

    const { searchParams } = new URL(request.url);
    const productId = searchParams.get('productId');
    const size = searchParams.get('size');

    // Opportunistically expire stale pending checkouts (>15m) at most once/60s
    const { cleanupStalePendingCheckouts } = await import('@/lib/releasePendingOrder');
    await cleanupStalePendingCheckouts(15).catch(() => {});

    if (!productId || !size) {
      return NextResponse.json({ error: 'Missing productId or size parameters' }, { status: 400 });
    }

    // Validate productId as a valid UUID format
    const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    if (!uuidRegex.test(productId)) {
      return NextResponse.json({ error: 'Invalid product ID format' }, { status: 400 });
    }

    // Validate size enum
    const sizeValidation = SizeEnum.safeParse(size);
    if (!sizeValidation.success) {
      return NextResponse.json({ error: 'Invalid size value' }, { status: 400 });
    }

    // Query product
    const [product] = await db
      .select({
        stock_quantity: schema.products.stock_quantity,
        is_active: schema.products.is_active,
      })
      .from(schema.products)
      .where(eq(schema.products.id, productId))
      .limit(1);

    if (!product || !product.is_active) {
      return NextResponse.json({ error: 'Product not found or inactive' }, { status: 404 });
    }

    const canonicalSize = normalizeSize('all', size) || size;
    const stock = product.stock_quantity || {};
    const qty =
      stock[canonicalSize] !== undefined
        ? stock[canonicalSize]
        : stock[canonicalSize.toLowerCase()] !== undefined
        ? stock[canonicalSize.toLowerCase()]
        : stock[canonicalSize.toUpperCase()] !== undefined
        ? stock[canonicalSize.toUpperCase()]
        : stock[size] !== undefined
        ? stock[size]
        : 0;
    const inStock = qty > 0;
    const lowStock = inStock && qty <= 3;

    return new NextResponse(
      JSON.stringify({
        productId,
        size: canonicalSize,
        available: qty,
        inStock,
        lowStock,
      }),
      {
        status: 200,
        headers: {
          'Content-Type': 'application/json',
          'Cache-Control': 'no-store, max-age=0',
        },
      }
    );

  } catch (error) {
    console.error('Stock check API error:', error);
    return NextResponse.json({ error: 'An unexpected server error occurred during stock check' }, { status: 500 });
  }
}

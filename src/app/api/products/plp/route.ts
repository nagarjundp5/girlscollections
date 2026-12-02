import { NextResponse } from 'next/server';
import { getPlpData } from '@/lib/plp-cache';
import { rateLimitPublicCatalogue } from '@/lib/rateLimit';

export const dynamic = 'force-dynamic';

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
    const rawParams: Record<string, string> = {};
    searchParams.forEach((value, key) => {
      rawParams[key] = value;
    });

    const { data } = await getPlpData(rawParams);

    return NextResponse.json(
      {
        products: data.products,
        total: data.total,
        hasMore: data.hasMore,
        page: data.page,
        limit: data.limit,
      },
      {
        headers: {
          'Cache-Control': 'public, s-maxage=300, stale-while-revalidate=600',
        },
      }
    );
  } catch (error) {
    console.error('[PLP API Error]:', error);
    return NextResponse.json({ error: 'Failed to load products' }, { status: 500 });
  }
}

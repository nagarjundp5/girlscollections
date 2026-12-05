export const dynamic = 'force-dynamic';

import { NextResponse } from 'next/server';
import { requireAdmin } from '@/lib/auth/admin';
import { db } from '@/db';
import * as schema from '@/db/schema';
import { eq } from 'drizzle-orm';

/**
 * GET /api/admin/products/check-images
 * Admin-only diagnostic endpoint that checks active product image URLs and reports any 404 / broken URLs.
 */
export async function GET() {
  const authResult = await requireAdmin();
  if (authResult instanceof NextResponse) return authResult;

  try {
    const rows = await db
      .select({
        id: schema.products.id,
        name: schema.products.name,
        slug: schema.products.slug,
        images: schema.products.images,
      })
      .from(schema.products)
      .where(eq(schema.products.is_active, true));

    const broken: Array<{
      productId: string;
      name: string;
      slug: string;
      url: string;
      status: number | string;
    }> = [];

    const tasks: Array<{ productId: string; name: string; slug: string; url: string }> = [];
    for (const p of rows) {
      const imgs = Array.isArray(p.images) ? p.images : [];
      for (const url of imgs) {
        if (typeof url === 'string' && url.trim().startsWith('http')) {
          tasks.push({ productId: p.id, name: p.name, slug: p.slug, url: url.trim() });
        }
      }
    }

    const CONCURRENCY = 10;
    for (let i = 0; i < tasks.length; i += CONCURRENCY) {
      const batch = tasks.slice(i, i + CONCURRENCY);
      await Promise.all(
        batch.map(async (item) => {
          try {
            const controller = new AbortController();
            const tid = setTimeout(() => controller.abort(), 5000);
            const res = await fetch(item.url, { method: 'HEAD', signal: controller.signal });
            clearTimeout(tid);
            if (!res.ok) {
              broken.push({ ...item, status: res.status });
            }
          } catch (err: any) {
            broken.push({ ...item, status: err?.name === 'AbortError' ? 'timeout' : 'network_error' });
          }
        })
      );
    }

    return NextResponse.json({
      checkedProducts: rows.length,
      checkedUrls: tasks.length,
      brokenCount: broken.length,
      broken,
    });
  } catch (err: any) {
    console.error('[check-images error]:', err);
    return NextResponse.json({ error: 'Failed to check product images' }, { status: 500 });
  }
}

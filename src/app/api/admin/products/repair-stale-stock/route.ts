export const dynamic = 'force-dynamic';

import { NextResponse } from 'next/server';
import { requireAdmin } from '@/lib/auth/admin';
import { firestoreService } from '@/lib/firestore';
import { releasePendingOrder } from '@/lib/releasePendingOrder';
import { db } from '@/db';
import * as schema from '@/db/schema';
import { eq } from 'drizzle-orm';
import { normalizeSize } from '@/lib/normalizeSize';

async function runRepair() {
  const cutoffMs = Date.now() - 15 * 60 * 1000;
  const rawCheckouts = await firestoreService.queryDocs('pending_checkouts', {});

  const releasedOrders: Array<{ orderId: string; orderNumber?: string; status: string; items: any[] }> = [];
  const activeHoldQty = new Map<string, number>();

  for (const c of rawCheckouts) {
    if (c.status === 'paid' || c.status === 'recovered') continue;
    const createdMs = c.created_at ? new Date(c.created_at).getTime() : 0;
    const isStale = createdMs < cutoffMs || c.status === 'cancelled' || c.status === 'payment_failed' || c.status === 'expired';

    if (isStale && c.stock_released !== true) {
      const targetStatus = c.status === 'pending' ? 'expired' : (c.status as 'cancelled' | 'payment_failed' | 'expired');
      const res = await releasePendingOrder(c.id, targetStatus);
      if (res.released) {
        releasedOrders.push({
          orderId: c.id,
          orderNumber: c.order_number,
          status: targetStatus,
          items: res.releasedItems || [],
        });
      }
    } else if (!isStale && c.status === 'pending' && Array.isArray(c.items)) {
      for (const item of c.items) {
        const pid = item.variantId || item.id || item.productId;
        const canonicalSize = normalizeSize('all', item.size) || item.size;
        if (pid && canonicalSize) {
          const k = `${pid}:${canonicalSize}`;
          activeHoldQty.set(k, (activeHoldQty.get(k) || 0) + Number(item.quantity ?? 1));
        }
      }
    }
  }

  // Reconcile Redis stock keys against Neon DB stock minus active <15m holds
  const fixedProducts: Array<{ productId: string; name: string; size: string; beforeRedis: number; restoredTo: number }> = [];
  try {
    const { redis } = await import('@/lib/redis');
    const [dbProducts, dbSizes] = await Promise.all([
      db
        .select({
          id: schema.products.id,
          name: schema.products.name,
          gender: schema.products.gender,
          stock_quantity: schema.products.stock_quantity,
        })
        .from(schema.products)
        .where(eq(schema.products.is_active, true)),
      db
        .select({
          product_id: schema.productSizes.product_id,
          size_key: schema.productSizes.size_key,
          stock: schema.productSizes.stock,
        })
        .from(schema.productSizes),
    ]);

    const sizeRowsByProduct = new Map<string, Array<{ size_key: string; stock: number }>>();
    for (const s of dbSizes) {
      const list = sizeRowsByProduct.get(s.product_id) || [];
      list.push({ size_key: s.size_key, stock: Number(s.stock ?? 0) });
      sizeRowsByProduct.set(s.product_id, list);
    }

    for (const prod of dbProducts) {
      const sizeEntries: Array<[string, number]> = [];
      const psRows = sizeRowsByProduct.get(prod.id);
      if (psRows && psRows.length > 0) {
        for (const r of psRows) sizeEntries.push([r.size_key, r.stock]);
      } else if (prod.stock_quantity && typeof prod.stock_quantity === 'object') {
        for (const [k, v] of Object.entries(prod.stock_quantity as Record<string, any>)) {
          sizeEntries.push([k, Number(v ?? 0)]);
        }
      }

      for (const [rawSize, dbQty] of sizeEntries) {
        const canonicalSize = normalizeSize(prod.gender, rawSize) || rawSize;
        const redisKey = `stock:${prod.id}:${canonicalSize}`;
        const rawRedis = await redis.get<number | string>(redisKey);
        if (rawRedis === null || rawRedis === undefined) continue;

        const redisQty = Number(rawRedis);
        const activeHold = activeHoldQty.get(`${prod.id}:${canonicalSize}`) || 0;
        const expectedQty = Math.max(0, dbQty - activeHold);

        if (redisQty < expectedQty) {
          await redis.set(redisKey, expectedQty);
          fixedProducts.push({
            productId: prod.id,
            name: prod.name,
            size: canonicalSize,
            beforeRedis: redisQty,
            restoredTo: expectedQty,
          });
        }
      }
    }
  } catch (err) {
    console.warn('[repair-stale-stock] Redis reconciliation warning:', err);
  }

  return {
    success: true,
    releasedOrdersCount: releasedOrders.length,
    releasedOrders,
    fixedProductsCount: fixedProducts.length,
    fixedProducts,
  };
}

export async function GET() {
  const authResult = await requireAdmin();
  if (authResult instanceof NextResponse) return authResult;
  try {
    return NextResponse.json(await runRepair());
  } catch (err) {
    console.error('[GET /api/admin/products/repair-stale-stock] Error:', err);
    return NextResponse.json({ error: 'Repair failed' }, { status: 500 });
  }
}

export async function POST() {
  const authResult = await requireAdmin();
  if (authResult instanceof NextResponse) return authResult;
  try {
    return NextResponse.json(await runRepair());
  } catch (err) {
    console.error('[POST /api/admin/products/repair-stale-stock] Error:', err);
    return NextResponse.json({ error: 'Repair failed' }, { status: 500 });
  }
}

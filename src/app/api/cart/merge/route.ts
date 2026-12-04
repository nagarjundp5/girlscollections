export const dynamic = 'force-dynamic';

import { NextResponse } from 'next/server';
import { getAuthUserId } from '@/lib/auth/getAuthUserId';
import { db } from '@/db';
import * as schema from '@/db/schema';
import { eq, inArray } from 'drizzle-orm';
import { z } from 'zod';

const guestItemSchema = z.object({
  productId: z.string().min(1),
  size: z.string().min(1),
  colour: z.string().optional().default('Standard'),
  gender: z.string().optional(),
  quantity: z.number().int().min(1).max(20),
  price: z.number().min(0),
  title: z.string().min(1),
  image: z.string().optional().default(''),
  slug: z.string().optional().default(''),
});

const mergeSchema = z.object({
  guestItems: z.array(guestItemSchema).default([]),
});

function normColour(c?: string | null): string {
  const s = (c || '').trim();
  return s || 'Standard';
}

export async function POST(request: Request) {
  try {
    const userId = await getAuthUserId(request);
    if (!userId) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const body = await request.json();
    const parsed = mergeSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: 'Invalid guest cart payload' }, { status: 400 });
    }

    const { guestItems } = parsed.data;

    const result = await db.transaction(async (tx: any) => {
      // 1. Load existing Neon cart for this user
      const [existingRow] = await tx
        .select()
        .from(schema.userCarts)
        .where(eq(schema.userCarts.user_id, userId))
        .limit(1);

      const existingItems = Array.isArray(existingRow?.items) ? existingRow.items : [];

      // 2. Merge & dedupe by productId + colour + size (sum quantities)
      const mergedMap = new Map<string, {
        productId: string;
        size: string;
        colour: string;
        gender?: string;
        quantity: number;
        price: number;
        title: string;
        image: string;
        slug: string;
      }>();

      for (const item of [...existingItems, ...guestItems]) {
        const colour = normColour(item.colour);
        const key = `${item.productId}::${colour.toLowerCase()}::${item.size}`;
        const prev = mergedMap.get(key);
        if (prev) {
          prev.quantity += item.quantity;
          if (!prev.image && item.image) prev.image = item.image;
          if (!prev.slug && item.slug) prev.slug = item.slug;
          if (!prev.gender && item.gender) prev.gender = item.gender;
        } else {
          mergedMap.set(key, {
            productId: item.productId,
            size: item.size,
            colour,
            gender: item.gender,
            quantity: item.quantity,
            price: item.price,
            title: item.title,
            image: item.image || '',
            slug: item.slug || '',
          });
        }
      }

      const combined = Array.from(mergedMap.values());
      if (combined.length === 0) {
        return { items: [], droppedItems: [] as string[], stockMap: {} as Record<string, number> };
      }

      // 3. Batch fetch live products, sizes, and variants (no N+1)
      const productIds = Array.from(new Set(combined.map((i) => i.productId)));

      const [dbProducts, dbSizes, dbVariants] = await Promise.all([
        tx
          .select({
            id: schema.products.id,
            name: schema.products.name,
            slug: schema.products.slug,
            price: schema.products.price,
            gender: schema.products.gender,
            is_active: schema.products.is_active,
            stock_quantity: schema.products.stock_quantity,
          })
          .from(schema.products)
          .where(inArray(schema.products.id, productIds)),
        tx
          .select({
            product_id: schema.productSizes.product_id,
            size_key: schema.productSizes.size_key,
            price: schema.productSizes.price,
            stock: schema.productSizes.stock,
          })
          .from(schema.productSizes)
          .where(inArray(schema.productSizes.product_id, productIds)),
        tx
          .select({
            product_id: schema.productVariants.product_id,
            colour_name: schema.productVariants.colour_name,
            stock_quantity: schema.productVariants.stock_quantity,
            price_override: schema.productVariants.price_override,
          })
          .from(schema.productVariants)
          .where(inArray(schema.productVariants.product_id, productIds)),
      ]);

      const prodMap = new Map<string, any>(dbProducts.map((p: any) => [p.id, p]));
      const sizeMap = new Map<string, any>(dbSizes.map((s: any) => [`${s.product_id}::${s.size_key}`, s]));
      const variantMap = new Map<string, any>(
        dbVariants.map((v: any) => [`${v.product_id}::${(v.colour_name || '').trim().toLowerCase()}`, v])
      );

      const finalItems: typeof combined = [];
      const droppedItems: string[] = [];
      const stockMap: Record<string, number> = {};

      for (const item of combined) {
        const prod = prodMap.get(item.productId);
        if (!prod || !prod.is_active) {
          droppedItems.push(`${item.title} (${item.size})`);
          continue;
        }

        const variant = variantMap.get(`${item.productId}::${item.colour.toLowerCase()}`);
        const sizeRow = sizeMap.get(`${item.productId}::${item.size}`);
        const prodStockMap = (prod.stock_quantity as Record<string, any>) || {};
        const variantStockMap = (variant?.stock_quantity as Record<string, any>) || {};

        let available: number | undefined;
        if (variant && variantStockMap[item.size] !== undefined) {
          available = Number(variantStockMap[item.size]);
        } else if (sizeRow?.stock !== undefined && sizeRow?.stock !== null) {
          available = Number(sizeRow.stock);
        } else if (prodStockMap[item.size] !== undefined) {
          available = Number(prodStockMap[item.size]);
        }

        if (available !== undefined && available <= 0) {
          droppedItems.push(`${prod.name || item.title} (${item.size})`);
          continue;
        }

        const cappedQty = available !== undefined ? Math.min(item.quantity, available, 20) : Math.min(item.quantity, 20);
        const livePrice =
          variant?.price_override ??
          sizeRow?.price ??
          prod.price ??
          item.price;

        stockMap[`${item.productId}::${item.size}`] = available ?? 10;

        finalItems.push({
          ...item,
          title: prod.name || item.title,
          slug: prod.slug || item.slug,
          gender: prod.gender || item.gender,
          price: livePrice,
          quantity: cappedQty,
        });
      }

      const total = finalItems.reduce((sum, i) => sum + i.price * i.quantity, 0);

      await tx
        .insert(schema.userCarts)
        .values({
          user_id: userId,
          items: finalItems,
          total,
          status: 'active',
          updated_at: new Date(),
        })
        .onConflictDoUpdate({
          target: schema.userCarts.user_id,
          set: {
            items: finalItems,
            total,
            status: 'active',
            updated_at: new Date(),
          },
        });

      return { items: finalItems, droppedItems, stockMap };
    });

    return NextResponse.json({
      success: true,
      items: result.items,
      droppedItems: result.droppedItems,
      stockMap: result.stockMap,
    });
  } catch (err: any) {
    console.error('[Cart Merge Error]:', err?.message || 'Unknown error');
    return NextResponse.json({ error: 'Failed to merge cart' }, { status: 500 });
  }
}

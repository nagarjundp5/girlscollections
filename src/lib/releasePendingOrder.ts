import { firestoreService } from '@/lib/firestore';

export type ReleaseReason = 'cancelled' | 'payment_failed' | 'expired';

export interface ReleaseResult {
  released: boolean;
  alreadyHandled?: boolean;
  reason?: string;
  releasedItems?: Array<{ productId: string; size: string; quantity: number }>;
}

/**
 * Idempotently marks a Firestore pending_checkout as cancelled/payment_failed/expired
 * and releases its Redis stock claims & idempotency locks.
 * Never touches orders that are already paid.
 */
export async function releasePendingOrder(
  orderId: string,
  reason: ReleaseReason = 'cancelled',
  options?: { expectedUserId?: string | null }
): Promise<ReleaseResult> {
  if (!orderId) return { released: false, reason: 'missing_order_id' };

  const checkout = await firestoreService.getDoc('pending_checkouts', orderId);
  if (!checkout) {
    return { released: false, alreadyHandled: true, reason: 'not_found' };
  }

  // Ownership check when called from client-facing endpoint
  if (options?.expectedUserId !== undefined && options.expectedUserId !== null) {
    if (checkout.user_id && checkout.user_id !== options.expectedUserId) {
      return { released: false, reason: 'forbidden' };
    }
  }

  // Never release or expire an already-paid order
  if (checkout.status === 'paid' || checkout.status === 'recovered') {
    return { released: false, alreadyHandled: true, reason: 'already_paid' };
  }

  // Idempotent guard: if stock was already released, do not release twice
  if (checkout.stock_released === true) {
    return { released: false, alreadyHandled: true, reason: 'already_released' };
  }

  const nowIso = new Date().toISOString();

  // Mark released in Firestore first so concurrent calls see stock_released=true
  await firestoreService.updateDoc('pending_checkouts', orderId, {
    status: reason,
    stock_released: true,
    released_at: nowIso,
    updated_at: nowIso,
  });

  const releasedItems: Array<{ productId: string; size: string; quantity: number }> = [];
  const items: any[] = Array.isArray(checkout.items) ? checkout.items : [];

  try {
    const { releaseUnitSafe } = await import('@/lib/stock-gate');
    for (const item of items) {
      const pid = item.variantId || item.id || item.productId;
      const size = item.size;
      const qty = Number(item.quantity ?? 1);
      if (pid && size && qty > 0) {
        await releaseUnitSafe(pid, size, qty);
        releasedItems.push({ productId: pid, size, quantity: qty });
      }
    }
  } catch (err) {
    console.error(`[releasePendingOrder] Redis release error for ${orderId}:`, err);
  }

  // Clean up idempotency keys so user can retry immediately
  try {
    const { redis } = await import('@/lib/redis');
    if (checkout.idempotency_key) {
      await redis.del(`idem_resp:${checkout.idempotency_key}`).catch(() => {});
    }
    const identities = [checkout.user_id, checkout.customer_phone].filter(Boolean);
    for (const ident of identities) {
      for (const item of items) {
        const pid = item.id || item.productId;
        if (pid && item.size) {
          await redis.del(`idem:${ident}:${pid}:${item.size}`).catch(() => {});
        }
      }
    }
  } catch {}

  return { released: true, releasedItems };
}

/**
 * Opportunistically expires pending_checkouts older than maxAgeMinutes (default 15m)
 * and releases their held stock. Throttled via Redis lock so it runs at most once per 60s.
 */
export async function cleanupStalePendingCheckouts(maxAgeMinutes = 15, force = false): Promise<number> {
  try {
    if (!force) {
      try {
        const { redis } = await import('@/lib/redis');
        const acquired = await redis.set('cleanup:stale_pending:lock', '1', { nx: true, ex: 60 });
        if (!acquired) return 0;
      } catch {}
    }

    const rawCheckouts = await firestoreService.queryDocs('pending_checkouts', {
      where: [{ field: 'status', op: '==', value: 'pending' }],
    });

    const cutoffMs = Date.now() - maxAgeMinutes * 60 * 1000;
    let releasedCount = 0;

    for (const c of rawCheckouts) {
      if (c.stock_released === true) continue;
      const createdMs = c.created_at ? new Date(c.created_at).getTime() : 0;
      const expiresMs = c.hold_expires_at ? new Date(c.hold_expires_at).getTime() : Infinity;
      if (createdMs < cutoffMs || expiresMs < Date.now()) {
        const res = await releasePendingOrder(c.id, 'expired');
        if (res.released) releasedCount++;
      }
    }

    return releasedCount;
  } catch (err) {
    console.warn('[cleanupStalePendingCheckouts] Warning:', err);
    return 0;
  }
}

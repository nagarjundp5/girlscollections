export const dynamic = 'force-dynamic';

import { NextResponse } from 'next/server';
import { getAuthUserId } from '@/lib/auth/getAuthUserId';
import { releasePendingOrder } from '@/lib/releasePendingOrder';
import { z } from 'zod';

const CancelPendingSchema = z.object({
  orderId: z.string().min(1),
  reason: z.enum(['cancelled', 'payment_failed']).optional().default('cancelled'),
});

export async function POST(req: Request) {
  try {
    const userId = await getAuthUserId(req);
    if (!userId) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const body = await req.json();
    const parsed = CancelPendingSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: 'Invalid request' }, { status: 400 });
    }

    const result = await releasePendingOrder(parsed.data.orderId, parsed.data.reason, {
      expectedUserId: userId,
    });

    if (result.reason === 'forbidden') {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }

    return NextResponse.json({
      success: true,
      released: result.released,
      alreadyHandled: result.alreadyHandled || false,
    });
  } catch (err: any) {
    console.error('[POST /api/orders/cancel-pending] Error:', err);
    return NextResponse.json({ error: 'Failed to release pending order' }, { status: 500 });
  }
}

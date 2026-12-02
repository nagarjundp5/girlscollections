export const dynamic = 'force-dynamic';

import { NextResponse } from 'next/server';
import { verifyQStashSignature } from '@/lib/orchestration/qstash-client';
import { firestoreService } from '@/lib/firestore';
import { confirmAndWriteOrder } from '@/lib/order-db-helper';
import { db } from '@/db';
import * as schema from '@/db/schema';
import { eq } from 'drizzle-orm';
import { getRazorpayClient } from '@/lib/razorpay';
import { Client } from '@upstash/qstash';
import { getSiteUrl, getQStashPublishHeaders } from '@/lib/getSiteUrl';
import { siteConfig } from '@/lib/siteConfig';

/**
 * POST /api/webhooks/qstash/order-recovery
 *
 * Durable background recovery worker for paid unfulfilled orders.
 * Guaranteed idempotency: if order is already written, commits nothing and marks recovered.
 * Retries up to 5 times with exponential backoff; if permanent failure, initiates auto-refund.
 */
export async function POST(request: Request) {
  try {
    const rawBody = await request.text();

    const isValid = await verifyQStashSignature(request, rawBody);
    if (!isValid) {
      console.warn('[OrderRecovery Worker] Unauthorized signature');
      return NextResponse.json({ error: 'Unauthorized QStash signature' }, { status: 401 });
    }

    const payload = JSON.parse(rawBody);
    const { orderId, razorpayPaymentId, attempt = 1 } = payload;

    if (!razorpayPaymentId) {
      return NextResponse.json({ error: 'Missing razorpayPaymentId' }, { status: 400 });
    }

    console.log(`[OrderRecovery Worker] Processing recovery for payment ${razorpayPaymentId}, order ${orderId}, attempt ${attempt}`);

    // 1. Idempotency Check: see if payment OR order already exists in Neon DB
    const [existingPayment] = await db
      .select()
      .from(schema.payments)
      .where(eq(schema.payments.razorpay_payment_id, razorpayPaymentId))
      .limit(1);

    if (existingPayment) {
      console.log(`[OrderRecovery Worker] Payment ${razorpayPaymentId} already committed. Marking recovered.`);
      await firestoreService.updateDoc('paid_unfulfilled', razorpayPaymentId, {
        status: 'recovered',
        order_id: existingPayment.order_id,
        updated_at: new Date().toISOString(),
      }).catch(() => {});
      return NextResponse.json({ success: true, message: 'Already committed' });
    }

    if (orderId) {
      const [existingOrder] = await db
        .select()
        .from(schema.orders)
        .where(eq(schema.orders.id, orderId))
        .limit(1);

      if (existingOrder) {
        console.log(`[OrderRecovery Worker] Order ${orderId} already committed. Marking recovered.`);
        await firestoreService.updateDoc('paid_unfulfilled', razorpayPaymentId, {
          status: 'recovered',
          order_id: existingOrder.id,
          order_number: existingOrder.order_number,
          updated_at: new Date().toISOString(),
        }).catch(() => {});
        return NextResponse.json({ success: true, message: 'Order already committed' });
      }
    }

    // 2. Fetch checkout doc
    let checkout = null;
    if (orderId) {
      checkout = await firestoreService.getDoc('pending_checkouts', orderId);
    }
    if (!checkout) {
      const unfulfilled = await firestoreService.getDoc('paid_unfulfilled', razorpayPaymentId);
      if (unfulfilled?.cartSnapshot) {
        checkout = {
          id: unfulfilled.orderId || orderId,
          order_number: unfulfilled.orderNumber,
          user_id: unfulfilled.user?.userId,
          customer_name: unfulfilled.user?.name,
          customer_email: unfulfilled.user?.email,
          customer_phone: unfulfilled.user?.phone,
          shipping_address: unfulfilled.cartSnapshot.shippingAddress || unfulfilled.cartSnapshot.shipping_address,
          items: unfulfilled.cartSnapshot.items,
          subtotal: unfulfilled.cartSnapshot.subtotal || unfulfilled.cartSnapshot.total,
          total: unfulfilled.cartSnapshot.total,
          shipping_charge: unfulfilled.cartSnapshot.shippingCharge || unfulfilled.cartSnapshot.shipping_charge || 0,
          discount_code: unfulfilled.cartSnapshot.discountCode || unfulfilled.cartSnapshot.discount_code,
          discount_amount: unfulfilled.cartSnapshot.discountAmount || unfulfilled.cartSnapshot.discount_amount || 0,
          fulfillment_type: unfulfilled.cartSnapshot.fulfillmentType || unfulfilled.cartSnapshot.fulfillment_type || 'delivery',
          payment_type: unfulfilled.cartSnapshot.paymentType || unfulfilled.cartSnapshot.payment_type || 'prepaid',
          deposit_amount: unfulfilled.cartSnapshot.deposit_amount,
          razorpay_order_id: unfulfilled.razorpayOrderId,
        };
      }
    }

    if (!checkout) {
      console.error(`[OrderRecovery Worker] No checkout found for payment ${razorpayPaymentId}`);
      return NextResponse.json({ error: 'Checkout not found' }, { status: 404 });
    }

    // 3. Attempt to confirm and write order
    try {
      const confirmedOrder = await confirmAndWriteOrder(checkout, razorpayPaymentId);
      console.log(`[OrderRecovery Worker] Order ${confirmedOrder.order_number} successfully recovered for payment ${razorpayPaymentId}`);

      await firestoreService.updateDoc('paid_unfulfilled', razorpayPaymentId, {
        status: 'recovered',
        order_id: confirmedOrder.id,
        order_number: confirmedOrder.order_number,
        updated_at: new Date().toISOString(),
      });

      if (orderId) {
        await firestoreService.updateDoc('pending_checkouts', orderId, {
          status: 'paid',
          payment_id: razorpayPaymentId,
          updated_at: new Date().toISOString(),
        });
      }

      return NextResponse.json({ success: true, orderNumber: confirmedOrder.order_number });
    } catch (createErr: any) {
      console.error(`[OrderRecovery Worker] Recovery attempt ${attempt} failed:`, createErr);

      const errMsg = createErr?.message || String(createErr);
      const isBusinessOutOfStock = errMsg.startsWith('OUT_OF_STOCK_REFUND:');

      if (!isBusinessOutOfStock && attempt < 5) {
        const nextAttempt = attempt + 1;
        const delaySeconds = Math.min(180, Math.pow(2, attempt) * 15); // 15s, 30s, 60s, 120s

        if (process.env.QSTASH_TOKEN) {
          const client = new Client({ token: process.env.QSTASH_TOKEN });
          await client.publishJSON({
            url: `${getSiteUrl()}/api/webhooks/qstash/order-recovery`,
            body: {
              orderId,
              razorpayPaymentId,
              attempt: nextAttempt,
            },
            delay: delaySeconds,
            headers: getQStashPublishHeaders(),
          });
        }

        await firestoreService.updateDoc('paid_unfulfilled', razorpayPaymentId, {
          attempts: nextAttempt,
          last_error: errMsg,
          updated_at: new Date().toISOString(),
        }).catch(() => {});

        return NextResponse.json({ success: false, message: `Requeued attempt ${nextAttempt} in ${delaySeconds}s` });
      } else if (isBusinessOutOfStock) {
        // Confirmed business failure (out of stock) -> initiate auto-refund
        console.warn(`[OrderRecovery Worker] Confirmed out-of-stock for ${razorpayPaymentId}. Initiating auto-refund.`);
        let refundSuccess = false;
        const razorpay = getRazorpayClient();

        if (razorpay) {
          try {
            const refundAmount = checkout.payment_type === 'cod_with_deposit' ? 20000 : checkout.total;
            await razorpay.payments.refund(razorpayPaymentId, {
              amount: refundAmount,
              notes: {
                reason: `Out of stock before order confirmation: ${errMsg}`,
                order_id: checkout.id,
                order_number: checkout.order_number,
              },
            });
            refundSuccess = true;
          } catch (refErr) {
            console.error('[OrderRecovery Worker] Razorpay refund error:', refErr);
          }
        }

        await firestoreService.updateDoc('paid_unfulfilled', razorpayPaymentId, {
          status: refundSuccess ? 'auto_refunded' : 'failed_needs_manual_refund',
          final_error: errMsg,
          updated_at: new Date().toISOString(),
        }).catch(() => {});

        return NextResponse.json({ success: false, refunded: refundSuccess, reason: 'out_of_stock' });
      } else {
        // Server/DB error after max retries -> DO NOT auto-refund. Mark needs_review & alert admin.
        console.error(
          `[OrderRecovery Worker] Max retries (5) reached for ${razorpayPaymentId} due to server/DB error. Marking needs_review (payment kept captured). Error: ${errMsg}`
        );

        await firestoreService.updateDoc('paid_unfulfilled', razorpayPaymentId, {
          status: 'needs_review',
          final_error: errMsg,
          updated_at: new Date().toISOString(),
        }).catch(() => {});

        if (process.env.RESEND_API_KEY) {
          try {
            const { Resend } = await import('resend');
            const resend = new Resend(process.env.RESEND_API_KEY);
            const alertTo = process.env.ADMIN_ALERT_EMAIL || siteConfig.email || 'thegirlscollections0@gmail.com';
            await resend.emails.send({
              from: process.env.RESEND_FROM_EMAIL || 'The Girls Collections <order@thegirlscollections.com>',
              to: [alertTo],
              subject: `[ACTION REQUIRED] Order Recovery Needs Review — ${checkout.order_number || orderId}`,
              html: `
                <div style="font-family:sans-serif;max-width:600px;margin:0 auto;padding:20px;border:1px solid #eee;border-radius:8px;">
                  <h2 style="color:#4A111E;">Order Recovery Needs Review</h2>
                  <p>Order recovery exhausted 5 retries due to a server/database error. <strong>No auto-refund was issued</strong>; the payment remains captured.</p>
                  <p><strong>Order ID:</strong> ${checkout.id || orderId}<br/>
                  <strong>Order Number:</strong> ${checkout.order_number || 'N/A'}<br/>
                  <strong>Razorpay Payment ID:</strong> ${razorpayPaymentId}<br/>
                  <strong>Payment Type:</strong> ${checkout.payment_type || 'prepaid'}</p>
                  <p><strong>Error:</strong><br/><code>${errMsg}</code></p>
                </div>
              `,
            });
          } catch (mailErr) {
            console.error('[OrderRecovery Worker] Failed to send needs_review alert email:', mailErr);
          }
        }

        return NextResponse.json({
          success: false,
          refunded: false,
          status: 'needs_review',
          error: 'Max retries exhausted; marked needs_review',
        });
      }
    }
  } catch (err: any) {
    console.error('[OrderRecovery Worker] Fatal exception:', err);
    return NextResponse.json({ error: err?.message || 'Internal error' }, { status: 500 });
  }
}


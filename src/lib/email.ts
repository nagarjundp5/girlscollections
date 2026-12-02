import { Resend } from 'resend';
import * as React from 'react';
import { OrderConfirmationEmail } from '@/components/OrderConfirmationEmail';
import { RefundConfirmationEmail } from '@/components/RefundConfirmationEmail';
import { PickupSuccessEmail } from '@/components/PickupSuccessEmail';
import { DeliverySuccessEmail } from '@/components/DeliverySuccessEmail';
import { DepositConfirmationEmail } from '@/components/DepositConfirmationEmail';
import { PaymentPendingReminderEmail } from '@/components/PaymentPendingReminderEmail';
import { DeliveryStatusEmail } from '@/components/DeliveryStatusEmail';
import { WishlistReminderEmail, WishlistEmailItem } from '@/components/WishlistReminderEmail';
import { siteConfig } from '@/lib/siteConfig';
import { getSizeLabel } from '@/data/masterSizes';

const resend = new Resend(process.env.RESEND_API_KEY || 're_dummy_for_build');

// The verified "from" address must match a domain you've added in Resend.
// Keep order@thegirlscollections.com ONLY as the Resend "from" sender
const FROM_ADDRESS = process.env.RESEND_FROM_EMAIL || 'The Girls Collections <order@thegirlscollections.com>';
const REPLY_TO_EMAIL = siteConfig.email;
const ADMIN_CC_EMAIL = siteConfig.email;

async function hasEmailBeenSent(lockKey: string): Promise<boolean> {
  try {
    const { redis } = await import('@/lib/redis');
    const cached = await redis.get(lockKey);
    if (cached) return true;
  } catch {
    // fallback to Neon check
  }
  try {
    const { db } = await import('@/db');
    const schema = await import('@/db/schema');
    const { eq } = await import('drizzle-orm');
    const [existing] = await db
      .select({ processed: schema.webhookEvents.processed })
      .from(schema.webhookEvents)
      .where(eq(schema.webhookEvents.event_id, lockKey))
      .limit(1);
    return Boolean(existing?.processed);
  } catch {
    return false;
  }
}

async function markEmailSent(lockKey: string, eventType: string): Promise<void> {
  try {
    const { redis } = await import('@/lib/redis');
    await redis.set(lockKey, 'true');
  } catch {
    // ignore redis error
  }
  try {
    const { db } = await import('@/db');
    const schema = await import('@/db/schema');
    await db
      .insert(schema.webhookEvents)
      .values({
        provider: 'resend',
        event_type: eventType,
        event_id: lockKey,
        payload: { sentAt: new Date().toISOString() },
        processed: true,
        processed_at: new Date(),
      })
      .onConflictDoNothing();
  } catch (err) {
    console.warn('[Email] Neon sent-flag write note:', err);
  }
}

async function enqueueEmailRetry(emailJob: Record<string, any>): Promise<void> {
  try {
    const token = process.env.QSTASH_TOKEN;
    if (!token || token.includes('placeholder') || token.includes('mock')) return;
    const { Client } = await import('@upstash/qstash');
    const { getSiteUrl, getQStashPublishHeaders } = await import('@/lib/getSiteUrl');
    const client = new Client({ token });
    await client.publishJSON({
      url: `${getSiteUrl()}/api/webhooks/qstash/email-retry`,
      body: emailJob,
      retries: 3,
      delay: 30,
      headers: getQStashPublishHeaders(),
    });
    console.log(`[Email] Enqueued QStash retry for ${emailJob.type} (${emailJob.orderNumber})`);
  } catch (qErr) {
    console.error('[Email] QStash retry enqueue failed:', qErr);
  }
}

/**
 * Sends a refund notification email to the customer by rendering a React component to static HTML.
 */
export async function sendRefundEmail({
  orderNumber,
  customerName,
  customerEmail,
  productName,
  refundAmountPaise,
}: {
  orderNumber: string;
  customerName: string;
  customerEmail: string | null | undefined;
  productName: string;
  refundAmountPaise: number;
}): Promise<void> {
  if (!process.env.RESEND_API_KEY) {
    console.warn('[Email] RESEND_API_KEY not set — skipping refund email.');
    return;
  }

  if (!customerEmail) {
    console.warn(`[Email] No customer email on order ${orderNumber} — skipping refund email.`);
    return;
  }

  try {
    // Dynamic import to bypass Next.js static build checks for react-dom/server in route handlers
    const { renderToStaticMarkup } = await import('react-dom/server');
    const htmlString = renderToStaticMarkup(
      React.createElement(RefundConfirmationEmail, {
        orderNumber,
        customerName,
        productName,
        refundAmountPaise,
      })
    );

    const { error } = await resend.emails.send({
      from: FROM_ADDRESS,
      to: [customerEmail],
      cc: [ADMIN_CC_EMAIL],
      replyTo: REPLY_TO_EMAIL,
      subject: `Refund Issued – Order ${orderNumber} | The Girls Collections`,
      html: htmlString,
    });

    if (error) {
      console.error(`[Email] Resend error for refund email on order ${orderNumber}:`, error);
      throw new Error(`Resend API Error: ${error.name} - ${error.message} (Code: ${(error as any).code || 'N/A'})`);
    } else {
      console.log(`[Email] Refund email sent successfully for order ${orderNumber} to ${customerEmail}`);
    }
  } catch (err: any) {
    console.error(`[Email] Failed to send refund email for order ${orderNumber}:`, err);
    throw err;
  }
}

/**
 * Sends an order confirmation email to the customer by rendering a React component to static HTML.
 * Supports optional COD/prepaid payment mode details, AWB and courier info.
 */
export async function sendOrderSuccessEmail({
  orderNumber,
  orderDate,
  customerName,
  customerPhone,
  customerEmail,
  items,
  totalPaise,
  shippingChargePaise,
  discountAmountPaise,
  fulfillmentType,
  pickupCode,
  shippingAddress,
  paymentMode,
  advancePaid,
  codBalance,
  awb,
  courierName,
  skipRetryEnqueue,
}: {
  orderNumber: string;
  orderDate?: string;
  customerName: string;
  customerPhone?: string | null;
  customerEmail: string | null | undefined;
  items: Array<{ name: string; size: string; quantity: number; price: number; image?: string }>;
  totalPaise: number;
  shippingChargePaise: number;
  discountAmountPaise: number;
  fulfillmentType: string;
  pickupCode: string | null;
  shippingAddress?: {
    line1: string;
    line2?: string;
    landmark?: string;
    city: string;
    state: string;
    pincode: string;
  } | null;
  paymentMode?: 'prepaid' | 'cod';
  advancePaid?: number;
  codBalance?: number;
  awb?: string;
  courierName?: string;
  skipRetryEnqueue?: boolean;
}): Promise<void> {
  if (!process.env.RESEND_API_KEY) {
    console.warn('[Email] RESEND_API_KEY not set — skipping order success email.');
    return;
  }

  if (!customerEmail) {
    console.warn(`[Email] No customer email on order ${orderNumber} — skipping order success email.`);
    return;
  }

  try {
    const lockKey = `email:confirmed:${orderNumber}`;
    if (await hasEmailBeenSent(lockKey)) {
      console.log(`[Email] Order success email already sent for order ${orderNumber} - skipping.`);
      return;
    }

    // Dynamic import to bypass Next.js static build checks for react-dom/server in route handlers
    const { renderToStaticMarkup } = await import('react-dom/server');
    const htmlString = renderToStaticMarkup(
      React.createElement(OrderConfirmationEmail, {
        orderNumber,
        orderDate,
        customerName,
        customerPhone,
        items,
        totalPaise,
        shippingChargePaise,
        discountAmountPaise,
        fulfillmentType,
        pickupCode,
        shippingAddress,
        paymentMode,
        advancePaid,
        codBalance,
        awb,
        courierName,
      })
    );

    const { error } = await resend.emails.send({
      from: FROM_ADDRESS,
      to: [customerEmail],
      cc: [ADMIN_CC_EMAIL],
      replyTo: REPLY_TO_EMAIL,
      subject: `Order Confirmed – Order ${orderNumber} | The Girls Collections`,
      html: htmlString,
    });

    if (error) {
      console.error(`[Email] Resend error for success email on order ${orderNumber}:`, error);
      throw new Error(`Resend API Error: ${error.name} - ${error.message} (Code: ${(error as any).code || 'N/A'})`);
    } else {
      await markEmailSent(lockKey, 'email_order_confirmed');
      console.log(`[Email] Order success email sent successfully for order ${orderNumber} to ${customerEmail}`);
    }
  } catch (err: any) {
    console.error(`[Email] Failed to send order success email for order ${orderNumber}:`, err);
    if (!skipRetryEnqueue) {
      await enqueueEmailRetry({
        type: 'order_confirmed',
        orderNumber,
        orderDate,
        customerName,
        customerPhone,
        customerEmail,
        items,
        totalPaise,
        shippingChargePaise,
        discountAmountPaise,
        fulfillmentType,
        pickupCode,
        shippingAddress,
        paymentMode,
        advancePaid,
        codBalance,
        awb,
        courierName,
      });
    }
  }
}

/**
 * Sends a pickup success notification email to the customer.
 */
export async function sendPickupSuccessEmail({
  orderNumber,
  customerName,
  customerEmail,
  items,
  totalPaise,
}: {
  orderNumber: string;
  customerName: string;
  customerEmail: string | null | undefined;
  items: Array<{ name: string; size: string; quantity: number; price: number }>;
  totalPaise: number;
}): Promise<void> {
  if (!process.env.RESEND_API_KEY) {
    console.warn('[Email] RESEND_API_KEY not set — skipping pickup success email.');
    return;
  }

  if (!customerEmail) {
    console.warn(`[Email] No customer email on order ${orderNumber} — skipping pickup success email.`);
    return;
  }

  try {
    const { renderToStaticMarkup } = await import('react-dom/server');
    const htmlString = renderToStaticMarkup(
      React.createElement(PickupSuccessEmail, {
        orderNumber,
        customerName,
        items,
        totalPaise,
      })
    );

    const { error } = await resend.emails.send({
      from: FROM_ADDRESS,
      to: [customerEmail],
      cc: [ADMIN_CC_EMAIL],
      replyTo: REPLY_TO_EMAIL,
      subject: `Collected: Order ${orderNumber} | The Girls Collections`,
      html: htmlString,
    });

    if (error) {
      console.error(`[Email] Resend error for pickup success email on order ${orderNumber}:`, error);
      throw new Error(`Resend API Error: ${error.name} - ${error.message}`);
    } else {
      console.log(`[Email] Pickup success email sent successfully for order ${orderNumber} to ${customerEmail}`);
    }
  } catch (err: any) {
    console.error(`[Email] Failed to send pickup success email for order ${orderNumber}:`, err);
    throw err;
  }
}

/**
 * Sends a delivery success notification email to the customer.
 */
export async function sendDeliverySuccessEmail({
  orderNumber,
  customerName,
  customerEmail,
  items,
  totalPaise,
  courierPartner,
  trackingNumber,
  trackingUrl,
  skipRetryEnqueue,
}: {
  orderNumber: string;
  customerName: string;
  customerEmail: string | null | undefined;
  items: Array<{ name: string; size: string; quantity: number; price: number }>;
  totalPaise: number;
  courierPartner?: string | null;
  trackingNumber?: string | null;
  trackingUrl?: string | null;
  skipRetryEnqueue?: boolean;
}): Promise<void> {
  if (!process.env.RESEND_API_KEY) {
    console.warn('[Email] RESEND_API_KEY not set — skipping delivery success email.');
    return;
  }

  if (!customerEmail) {
    console.warn(`[Email] No customer email on order ${orderNumber} — skipping delivery success email.`);
    return;
  }

  try {
    const lockKey = `email:delivery:${orderNumber}:delivered`;
    if (await hasEmailBeenSent(lockKey)) {
      console.log(`[Email] Delivery success email already sent for order ${orderNumber} - skipping.`);
      return;
    }

    const { renderToStaticMarkup } = await import('react-dom/server');
    const htmlString = renderToStaticMarkup(
      React.createElement(DeliverySuccessEmail, {
        orderNumber,
        customerName,
        items,
        totalPaise,
        courierPartner,
        trackingNumber,
        trackingUrl,
      })
    );

    const { error } = await resend.emails.send({
      from: FROM_ADDRESS,
      to: [customerEmail],
      cc: [ADMIN_CC_EMAIL],
      replyTo: REPLY_TO_EMAIL,
      subject: `Delivered: Order ${orderNumber} | The Girls Collections`,
      html: htmlString,
    });

    if (error) {
      console.error(`[Email] Resend error for delivery success email on order ${orderNumber}:`, error);
      throw new Error(`Resend API Error: ${error.name} - ${error.message}`);
    } else {
      await markEmailSent(lockKey, 'email_order_delivered');
      console.log(`[Email] Delivery success email sent successfully for order ${orderNumber} to ${customerEmail}`);
    }
  } catch (err: any) {
    console.error(`[Email] Failed to send delivery success email for order ${orderNumber}:`, err);
    if (!skipRetryEnqueue) {
      await enqueueEmailRetry({
        type: 'delivered',
        orderNumber,
        customerName,
        customerEmail,
        items,
        totalPaise,
        courierPartner,
        trackingNumber,
        trackingUrl,
      });
    }
  }
}

/**
 * Sends a COD deposit receipt & order confirmation email to the customer.
 */
export async function sendDepositConfirmationEmail({
  orderNumber,
  customerName,
  customerEmail,
  items,
  totalPaise,
  shippingChargePaise,
  discountAmountPaise,
  fulfillmentType,
  pickupCode,
  shippingAddress,
}: {
  orderNumber: string;
  customerName: string;
  customerEmail: string | null | undefined;
  items: Array<{ name: string; size: string; quantity: number; price: number }>;
  totalPaise: number;
  shippingChargePaise: number;
  discountAmountPaise: number;
  fulfillmentType: string;
  pickupCode: string | null;
  shippingAddress?: {
    line1: string;
    line2?: string;
    landmark?: string;
    city: string;
    state: string;
    pincode: string;
  } | null;
}): Promise<void> {
  if (!process.env.RESEND_API_KEY) {
    console.warn('[Email] RESEND_API_KEY not set — skipping deposit success email.');
    return;
  }

  if (!customerEmail) {
    console.warn(`[Email] No customer email on order ${orderNumber} — skipping deposit success email.`);
    return;
  }

  try {
    const lockKey = `email:confirmed:${orderNumber}`;
    const { redis } = await import('@/lib/redis');
    const alreadySent = await redis.get(lockKey);
    if (alreadySent) {
      console.log(`[Email] Deposit success email already sent for order ${orderNumber} - skipping.`);
      return;
    }

    const { renderToStaticMarkup } = await import('react-dom/server');
    const htmlString = renderToStaticMarkup(
      React.createElement(DepositConfirmationEmail, {
        orderNumber,
        customerName,
        items,
        totalPaise,
        shippingChargePaise,
        discountAmountPaise,
        fulfillmentType,
        pickupCode,
        shippingAddress,
      })
    );

    const { error } = await resend.emails.send({
      from: FROM_ADDRESS,
      to: [customerEmail],
      cc: [ADMIN_CC_EMAIL],
      replyTo: REPLY_TO_EMAIL,
      subject: `COD Order Confirmed – Order ${orderNumber} | The Girls Collections`,
      html: htmlString,
    });

    if (error) {
      console.error(`[Email] Resend error for deposit success email on order ${orderNumber}:`, error);
      throw new Error(`Resend API Error: ${error.name} - ${error.message}`);
    } else {
      await redis.set(lockKey, 'true');
      console.log(`[Email] Deposit success email sent successfully for order ${orderNumber} to ${customerEmail}`);
    }
  } catch (err: any) {
    console.error(`[Email] Failed to send deposit success email for order ${orderNumber}:`, err);
    throw err;
  }
}

/**
 * Sends an incomplete prepaid order payment pending reminder email.
 */
export async function sendPaymentPendingReminderEmail({
  orderNumber,
  customerName,
  customerEmail,
  items,
  totalPaise,
  minutesRemaining,
}: {
  orderNumber: string;
  customerName: string;
  customerEmail: string | null | undefined;
  items: Array<{ name: string; size: string; quantity: number; price: number }>;
  totalPaise: number;
  minutesRemaining: number;
}): Promise<void> {
  if (!process.env.RESEND_API_KEY) {
    console.warn('[Email] RESEND_API_KEY not set — skipping payment reminder email.');
    return;
  }

  if (!customerEmail) {
    console.warn(`[Email] No customer email on order ${orderNumber} — skipping payment reminder email.`);
    return;
  }

  try {
    const { renderToStaticMarkup } = await import('react-dom/server');
    const htmlString = renderToStaticMarkup(
      React.createElement(PaymentPendingReminderEmail, {
        orderNumber,
        customerName,
        items,
        totalPaise,
        minutesRemaining,
      })
    );

    const { error } = await resend.emails.send({
      from: FROM_ADDRESS,
      to: [customerEmail],
      replyTo: REPLY_TO_EMAIL,
      subject: `Action Required: Complete your order ${orderNumber} | The Girls Collections`,
      html: htmlString,
    });

    if (error) {
      console.error(`[Email] Resend error for payment reminder email on order ${orderNumber}:`, error);
      throw new Error(`Resend API Error: ${error.name} - ${error.message}`);
    } else {
      console.log(`[Email] Payment reminder email sent successfully for order ${orderNumber} to ${customerEmail}`);
    }
  } catch (err: any) {
    console.error(`[Email] Failed to send payment reminder email for order ${orderNumber}:`, err);
    throw err;
  }
}

/**
 * Sends an abandoned cart recovery email.
 */
export async function sendAbandonedCartEmail({
  customerName,
  customerEmail,
  items,
  totalPaise,
  orderNumber,
}: {
  customerName: string;
  customerEmail: string | null | undefined;
  items: Array<{ name: string; size: string; quantity: number; price: number }>;
  totalPaise: number;
  orderNumber: string;
}): Promise<void> {
  if (!process.env.RESEND_API_KEY) {
    throw new Error('RESEND_API_KEY not set — cannot send abandoned cart email');
  }

  if (!customerEmail) {
    throw new Error(`No customer email specified for abandoned cart email`);
  }

  try {
    const itemsHtml = items.map(item => `
      <div style="margin-bottom: 12px; padding: 12px; border: 1px solid #eaeaea;">
        <p style="margin: 0; font-weight: bold;">${item.name} (${getSizeLabel(item.size)})</p>
        <p style="margin: 4px 0 0 0; color: #666; font-size: 14px;">Qty: ${item.quantity} | ₹${(item.price / 100).toFixed(2)}</p>
      </div>
    `).join('');

    const htmlString = `
      <div style="font-family: sans-serif; max-width: 600px; margin: 0 auto; padding: 20px; border: 1px solid #eaeaea; border-radius: 8px;">
        <h2 style="text-transform: uppercase; letter-spacing: 0.1em; border-bottom: 2px solid black; padding-bottom: 10px;">Did you leave something behind?</h2>
        <p>Hey ${customerName},</p>
        <p>We noticed you left items in your cart. Your temporary reservation has expired, but you can still grab them before they sell out completely!</p>
        
        <div style="margin: 20px 0;">
          ${itemsHtml}
        </div>

        <p style="font-weight: bold; font-size: 18px;">Total: ₹${(totalPaise / 100).toFixed(2)}</p>

        <div style="margin: 30px 0; text-align: center;">
          <a href="${process.env.NEXT_PUBLIC_APP_URL || 'https://thegirlscollections.com'}/checkout" style="background-color: black; color: white; padding: 15px 30px; text-decoration: none; font-weight: bold; text-transform: uppercase; letter-spacing: 0.1em;">Complete Your Purchase</a>
        </div>

        <p style="font-size: 11px; color: #888; text-align: center; margin-top: 20px;">
          This is an automated shopping cart reminder from The Girls Collections. Order Ref: ${orderNumber}
        </p>
      </div>
    `;

    const { error } = await resend.emails.send({
      from: FROM_ADDRESS,
      to: [customerEmail],
      replyTo: REPLY_TO_EMAIL,
      subject: `Complete your purchase at The Girls Collections | Order Ref: ${orderNumber}`,
      html: htmlString,
    });

    if (error) {
      console.error(`[Email] Resend error for abandoned cart email:`, error);
      throw new Error(`Resend API Error: ${error.name} - ${error.message}`);
    } else {
      console.log(`[Email] Abandoned cart email sent successfully to ${customerEmail}`);
    }
  } catch (err: any) {
    console.error(`[Email] Failed to send abandoned cart email:`, err);
    throw err;
  }
}

/**
 * Sends a delivery fallback/refund alert to the admin email.
 */
export async function sendAdminFallbackAlertEmail({
  orderNumber,
  customerName,
  deliveryProvider,
  failureReason,
  refundStatus,
  refundAmountPaise,
}: {
  orderNumber: string;
  customerName: string;
  deliveryProvider: string;
  failureReason: string;
  refundStatus: string;
  refundAmountPaise: number;
}): Promise<void> {
  const adminEmail = process.env.ADMIN_ALERT_EMAIL || 'thegirlscollections0@gmail.com';
  if (!process.env.RESEND_API_KEY) {
    console.warn('[Email] RESEND_API_KEY not set — skipping admin fallback alert email.');
    return;
  }

  try {
    const htmlString = `
      <div style="font-family: sans-serif; max-width: 600px; margin: 0 auto; padding: 20px; border: 1px solid #eaeaea; border-radius: 8px;">
        <h2 style="color: #e63329; text-transform: uppercase; letter-spacing: 0.1em; border-bottom: 2px solid #e63329; padding-bottom: 10px;">⚠️ Delivery Fallback &amp; Refund Alert</h2>
        <p>An automated delivery downgrade occurred because the express logistics partner failed.</p>
        
        <table style="width: 100%; border-collapse: collapse; margin: 20px 0;">
          <tr>
            <td style="padding: 8px; border-bottom: 1px solid #eaeaea; font-weight: bold; width: 180px;">Order Number:</td>
            <td style="padding: 8px; border-bottom: 1px solid #eaeaea;">${orderNumber}</td>
          </tr>
          <tr>
            <td style="padding: 8px; border-bottom: 1px solid #eaeaea; font-weight: bold;">Customer:</td>
            <td style="padding: 8px; border-bottom: 1px solid #eaeaea;">${customerName}</td>
          </tr>
          <tr>
            <td style="padding: 8px; border-bottom: 1px solid #eaeaea; font-weight: bold;">Failed Provider:</td>
            <td style="padding: 8px; border-bottom: 1px solid #eaeaea;">${deliveryProvider}</td>
          </tr>
          <tr>
            <td style="padding: 8px; border-bottom: 1px solid #eaeaea; font-weight: bold;">Failure Reason:</td>
            <td style="padding: 8px; border-bottom: 1px solid #eaeaea; color: #e63329;">${failureReason}</td>
          </tr>
          <tr>
            <td style="padding: 8px; border-bottom: 1px solid #eaeaea; font-weight: bold;">Action Taken:</td>
            <td style="padding: 8px; border-bottom: 1px solid #eaeaea; font-weight: bold; color: #22c55e;">Downgraded to Standard Shiprocket</td>
          </tr>
          <tr>
            <td style="padding: 8px; border-bottom: 1px solid #eaeaea; font-weight: bold;">Refund Amount:</td>
            <td style="padding: 8px; border-bottom: 1px solid #eaeaea; font-weight: bold;">₹${(refundAmountPaise / 100).toFixed(2)}</td>
          </tr>
          <tr>
            <td style="padding: 8px; border-bottom: 1px solid #eaeaea; font-weight: bold;">Refund Status:</td>
            <td style="padding: 8px; border-bottom: 1px solid #eaeaea; font-weight: bold;">${refundStatus}</td>
          </tr>
        </table>

        <p style="color: #666; font-size: 12px; margin-top: 40px; border-top: 1px solid #eaeaea; padding-top: 20px;">
          This is an automated operational alert from The Girls Collections Checkout Engine.
        </p>
      </div>
    `;

    const { error } = await resend.emails.send({
      from: FROM_ADDRESS,
      to: [adminEmail],
      replyTo: REPLY_TO_EMAIL,
      subject: `[ALERT] Express Downgrade & Refund – Order ${orderNumber}`,
      html: htmlString,
    });

    if (error) {
      console.error(`[Email] Resend error for admin alert:`, error);
    } else {
      console.log(`[Email] Admin fallback alert email sent successfully to ${adminEmail}`);
    }
  } catch (err) {
    console.error(`[Email] Failed to send admin alert email:`, err);
  }
}

/**
 * Sends a dynamic delivery status update email to the customer with an Upstash Redis idempotency check.
 */
export async function sendDeliveryStatusEmail({
  orderNumber,
  customerName,
  customerEmail,
  status,
  items,
  totalPaise,
  courierPartner,
  trackingNumber,
  trackingUrl,
  skipRetryEnqueue,
}: {
  orderNumber: string;
  customerName: string;
  customerEmail: string | null | undefined;
  status: 'shipped' | 'out_for_delivery' | 'cancelled';
  items: Array<{ name: string; size: string; quantity: number; price: number }>;
  totalPaise: number;
  courierPartner?: string | null;
  trackingNumber?: string | null;
  trackingUrl?: string | null;
  skipRetryEnqueue?: boolean;
}): Promise<void> {
  if (!process.env.RESEND_API_KEY) {
    console.warn(`[Email] RESEND_API_KEY not set — skipping delivery status email for ${status}.`);
    return;
  }

  if (!customerEmail) {
    console.warn(`[Email] No customer email on order ${orderNumber} — skipping delivery status email for ${status}.`);
    return;
  }

  try {
    const lockKey = `email:delivery:${orderNumber}:${status}`;
    if (await hasEmailBeenSent(lockKey)) {
      console.log(`[Email] Delivery status email for ${status} already sent for order ${orderNumber} - skipping.`);
      return;
    }

    const { renderToStaticMarkup } = await import('react-dom/server');
    const htmlString = renderToStaticMarkup(
      React.createElement(DeliveryStatusEmail, {
        orderNumber,
        customerName,
        status,
        items,
        totalPaise,
        courierPartner,
        trackingNumber,
        trackingUrl,
      })
    );

    let subject = `Order Update – Order ${orderNumber} | The Girls Collections`;
    if (status === 'shipped') {
      subject = `Your order has shipped! – Order ${orderNumber} | The Girls Collections`;
    } else if (status === 'out_for_delivery') {
      subject = `Out for delivery – Order ${orderNumber} | The Girls Collections`;
    } else if (status === 'cancelled') {
      subject = `Cancelled: Order ${orderNumber} | The Girls Collections`;
    }

    const { error } = await resend.emails.send({
      from: FROM_ADDRESS,
      to: [customerEmail],
      cc: [ADMIN_CC_EMAIL],
      replyTo: REPLY_TO_EMAIL,
      subject,
      html: htmlString,
    });

    if (error) {
      console.error(`[Email] Resend error for delivery status email (${status}) on order ${orderNumber}:`, error);
      throw new Error(`Resend API Error: ${error.name} - ${error.message}`);
    } else {
      await markEmailSent(lockKey, `email_order_${status}`);
      console.log(`[Email] Delivery status email (${status}) sent successfully for order ${orderNumber} to ${customerEmail}`);
    }
  } catch (err: any) {
    console.error(`[Email] Failed to send delivery status email (${status}) for order ${orderNumber}:`, err);
    if (!skipRetryEnqueue) {
      await enqueueEmailRetry({
        type: status,
        orderNumber,
        customerName,
        customerEmail,
        items,
        totalPaise,
        courierPartner,
        trackingNumber,
        trackingUrl,
      });
    }
  }
}

/**
 * Sends a consolidated Wishlist Reminder email to the customer using Resend.
 */
export async function sendWishlistReminderEmail({
  customerEmail,
  customerName = 'Valued Customer',
  items,
  customSubject,
  offerCode,
}: {
  customerEmail: string;
  customerName?: string;
  items: WishlistEmailItem[];
  customSubject?: string;
  offerCode?: string;
}): Promise<void> {
  if (!process.env.RESEND_API_KEY) {
    console.warn('[Email] RESEND_API_KEY not set — skipping wishlist reminder email.');
    return;
  }

  if (!customerEmail || items.length === 0) {
    console.warn('[Email] Invalid email or empty wishlist items — skipping wishlist reminder email.');
    return;
  }

  try {
    const { renderToStaticMarkup } = await import('react-dom/server');
    const htmlString = renderToStaticMarkup(
      React.createElement(WishlistReminderEmail, {
        customerName,
        items,
        siteUrl: process.env.NEXT_PUBLIC_APP_URL || 'https://thegirlscollections.com',
        offerCode,
      })
    );

    const firstItemName = items[0]?.name || 'favorite item';
    const subject = customSubject || (
      items.length > 1
        ? `Still thinking about it? ${items.length} items waiting in your Wishlist | The Girls Collections`
        : `Still thinking about it? Your ${firstItemName} is waiting | The Girls Collections`
    );

    const { error } = await resend.emails.send({
      from: FROM_ADDRESS,
      to: [customerEmail],
      replyTo: REPLY_TO_EMAIL,
      subject,
      html: htmlString,
    });

    if (error) {
      console.error(`[Email] Resend error for wishlist reminder email to ${customerEmail}:`, error);
      throw new Error(`Resend API Error: ${error.name} - ${error.message}`);
    } else {
      console.log(`[Email] Wishlist reminder email sent successfully to ${customerEmail} for ${items.length} items.`);
    }
  } catch (err: any) {
    console.error(`[Email] Failed to send wishlist reminder email to ${customerEmail}:`, err);
    throw err;
  }
}

/**
 * Sends a cancellation notification email to the customer with inline HTML (no React component needed).
 */
export async function sendCancellationEmail({
  orderNumber,
  customerName,
  customerEmail,
  refundAmount,
  paymentMode,
  refundNote,
}: {
  orderNumber: string;
  customerName: string;
  customerEmail: string | null | undefined;
  refundAmount: number;
  paymentMode: 'prepaid' | 'cod';
  refundNote?: string | null;
}): Promise<void> {
  if (!process.env.RESEND_API_KEY) {
    console.warn('[Email] RESEND_API_KEY not set — skipping cancellation email.');
    return;
  }

  if (!customerEmail) {
    console.warn(`[Email] No customer email on order ${orderNumber} — skipping cancellation email.`);
    return;
  }

  try {
    const refundRupees = (refundAmount / 100).toFixed(2);
    const hasRefund = refundAmount > 0;

    const refundSection = hasRefund
      ? `
        <tr>
          <td style="padding: 10px 0; border-bottom: 1px solid #e8d5c4; font-weight: 600; color: #1a2744; width: 180px;">Refund Amount:</td>
          <td style="padding: 10px 0; border-bottom: 1px solid #e8d5c4; color: #b87a4b; font-weight: bold; font-size: 18px;">₹${refundRupees}</td>
        </tr>
        <tr>
          <td style="padding: 10px 0; border-bottom: 1px solid #e8d5c4; font-weight: 600; color: #1a2744;">Refund Method:</td>
          <td style="padding: 10px 0; border-bottom: 1px solid #e8d5c4; color: #555;">${paymentMode === 'prepaid' ? 'Original payment method (3-7 business days)' : 'Cash on Delivery booking – contact us for bank transfer'}</td>
        </tr>
        ${refundNote ? `
        <tr>
          <td style="padding: 10px 0; border-bottom: 1px solid #e8d5c4; font-weight: 600; color: #1a2744;">Note:</td>
          <td style="padding: 10px 0; border-bottom: 1px solid #e8d5c4; color: #555;">${refundNote}</td>
        </tr>` : ''}
      `
      : `
        <tr>
          <td colspan="2" style="padding: 10px 0; border-bottom: 1px solid #e8d5c4; color: #555;">
            No refund applicable for this cancellation.
          </td>
        </tr>
      `;

    const htmlString = `
      <!DOCTYPE html>
      <html>
      <head>
        <meta charset="utf-8">
        <meta name="viewport" content="width=device-width, initial-scale=1.0">
        <title>Order Cancelled – ${orderNumber}</title>
      </head>
      <body style="margin: 0; padding: 0; background-color: #f5f0eb; font-family: Georgia, serif;">
        <div style="max-width: 600px; margin: 40px auto; background-color: #ffffff; border-radius: 8px; overflow: hidden; box-shadow: 0 2px 8px rgba(0,0,0,0.08);">
          
          <!-- Header -->
          <div style="background-color: #1a2744; padding: 32px 40px; text-align: center;">
            <h1 style="margin: 0; color: #d4a76a; font-size: 24px; letter-spacing: 0.15em; text-transform: uppercase; font-weight: 400;">The Girls Collections</h1>
            <p style="margin: 8px 0 0 0; color: #9bb0d4; font-size: 13px; letter-spacing: 0.08em;">Order Cancellation Confirmation</p>
          </div>

          <!-- Body -->
          <div style="padding: 40px;">
            <p style="color: #1a2744; font-size: 16px; margin: 0 0 20px 0;">Dear ${customerName},</p>
            <p style="color: #555; font-size: 15px; line-height: 1.6; margin: 0 0 24px 0;">
              Your order has been successfully cancelled. We're sorry to see you go — if there's anything we can help with, please don't hesitate to reach out.
            </p>

            <!-- Order Details Table -->
            <table style="width: 100%; border-collapse: collapse; margin-bottom: 32px;">
              <tr>
                <td style="padding: 10px 0; border-bottom: 1px solid #e8d5c4; font-weight: 600; color: #1a2744; width: 180px;">Order Number:</td>
                <td style="padding: 10px 0; border-bottom: 1px solid #e8d5c4; color: #555;">${orderNumber}</td>
              </tr>
              <tr>
                <td style="padding: 10px 0; border-bottom: 1px solid #e8d5c4; font-weight: 600; color: #1a2744;">Payment Mode:</td>
                <td style="padding: 10px 0; border-bottom: 1px solid #e8d5c4; color: #555; text-transform: uppercase;">${paymentMode}</td>
              </tr>
              <tr>
                <td style="padding: 10px 0; border-bottom: 1px solid #e8d5c4; font-weight: 600; color: #1a2744;">Status:</td>
                <td style="padding: 10px 0; border-bottom: 1px solid #e8d5c4;">
                  <span style="display: inline-block; background-color: #fee2e2; color: #991b1b; padding: 4px 10px; border-radius: 4px; font-size: 13px; font-weight: 600;">Cancelled</span>
                </td>
              </tr>
              ${refundSection}
            </table>

            ${hasRefund ? `
            <div style="background-color: #fef9f0; border-left: 4px solid #d4a76a; padding: 16px 20px; margin-bottom: 24px; border-radius: 0 4px 4px 0;">
              <p style="margin: 0; color: #7a4f1a; font-size: 14px; line-height: 1.5;">
                <strong>Refund Update:</strong> Your refund of <strong>₹${refundRupees}</strong> has been queued for processing. 
                ${paymentMode === 'prepaid' ? 'It will be credited to your original payment method within 3-7 business days.' : 'Please contact us with your bank details to receive your COD booking refund.'}
              </p>
            </div>
            ` : ''}

            <p style="color: #555; font-size: 14px; line-height: 1.6; margin: 0 0 8px 0;">
              If you have any questions, reply to this email or contact us at:
            </p>
            <p style="margin: 0;">
              <a href="mailto:${siteConfig.email}" style="color: #1a2744; font-weight: 600;">${siteConfig.email}</a>
            </p>
          </div>

          <!-- Footer -->
          <div style="background-color: #f5f0eb; padding: 24px 40px; text-align: center; border-top: 1px solid #e8d5c4;">
            <p style="margin: 0; color: #999; font-size: 12px; letter-spacing: 0.05em;">
              © ${new Date().getFullYear()} The Girls Collections. All rights reserved.
            </p>
            <p style="margin: 8px 0 0 0; color: #bbb; font-size: 11px;">
              This is an automated message. Please do not reply to this email directly.
            </p>
          </div>
        </div>
      </body>
      </html>
    `;

    const { error } = await resend.emails.send({
      from: FROM_ADDRESS,
      to: [customerEmail],
      cc: [ADMIN_CC_EMAIL],
      replyTo: REPLY_TO_EMAIL,
      subject: `Order Cancelled – ${orderNumber} | The Girls Collections`,
      html: htmlString,
    });

    if (error) {
      console.error(`[Email] Resend error for cancellation email on order ${orderNumber}:`, error);
      throw new Error(`Resend API Error: ${error.name} - ${error.message}`);
    } else {
      console.log(`[Email] Cancellation email sent successfully for order ${orderNumber} to ${customerEmail}`);
    }
  } catch (err: any) {
    console.error(`[Email] Failed to send cancellation email for order ${orderNumber}:`, err);
    throw err;
  }
}


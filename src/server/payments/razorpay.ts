// Razorpay signature verification and payment settlement, shared by the
// checkout verify route and the webhook so that both behave identically.

import { createHmac, timingSafeEqual } from 'node:crypto';
import { db } from '@/lib/db';
import { notifyOrderEvent } from '@/server/notify';

/** Constant-time check of a hex HMAC-SHA256 signature. Fails closed. */
export function verifyRazorpaySignature(payload: string, signature: string, secret: string): boolean {
  if (!secret || !signature) return false;
  const expected = Buffer.from(createHmac('sha256', secret).update(payload).digest('hex'));
  const given = Buffer.from(signature);
  return given.length === expected.length && timingSafeEqual(given, expected);
}

/**
 * Apply a verified outcome to an order's payment. Safe to call repeatedly and
 * concurrently: the conditional update lets only one caller change the status,
 * and the order advances in the same transaction.
 */
export async function settleRazorpayPayment(
  orderId: string,
  status: 'SUCCEEDED' | 'FAILED',
  rawEvent?: object,
): Promise<void> {
  await db.$transaction(async (tx: any) => {
    // Never downgrade a succeeded (or refunded) payment.
    const claimed = await tx.payment.updateMany({
      where: { orderId, status: { notIn: ['SUCCEEDED', 'REFUNDED'] } },
      data: { status, rawEvent },
    });

    if (claimed.count === 0) {
      // The verify route may have won the race; still keep the webhook event.
      if (status === 'SUCCEEDED' && rawEvent) {
        await tx.payment.updateMany({ where: { orderId, status: 'SUCCEEDED' }, data: { rawEvent } });
      }
      return;
    }
    if (status !== 'SUCCEEDED') return;

    // Only ORDER moves on payment. (PROOF → ARTWORK is also a legal transition,
    // but it means "revision requested" and must not be triggered by payment.)
    const moved = await tx.order.updateMany({
      where: { id: orderId, status: 'ORDER' },
      data: { status: 'ARTWORK' },
    });
    if (moved.count === 1) {
      await tx.orderStatusEvent.create({
        data: { orderId, from: 'ORDER', to: 'ARTWORK', note: 'Payment captured (Razorpay)' },
      });
    }
  });

  // Deduplicated by (order, type, "paid"), so repeat calls send nothing.
  if (status === 'SUCCEEDED') {
    await notifyOrderEvent(orderId, 'order.update', 'Payment received', 'paid');
  }
}

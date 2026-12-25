import { handler, fail, ok } from '@/lib/api';
import { razorpayClient } from '@/server/payments/gateway';
import { settleRazorpayPayment, verifyRazorpaySignature } from '@/server/payments/razorpay';
import { db } from '@/lib/db';
import { activatePaidSubscription } from '@/server/tiers/service';

interface RazorpayEvent {
  event: string;
  payload?: {
    payment?: { entity?: { order_id?: string; amount?: number; currency?: string } };
  };
}

// Authoritative Razorpay payment status (PRD §08). Signature-verified webhook.
export const POST = handler(async (req: Request) => {
  if (!razorpayClient()) return fail(503, 'Razorpay is not configured on this server.');

  const sig = req.headers.get('x-razorpay-signature');
  const secret = process.env.RAZORPAY_WEBHOOK_SECRET;
  if (!sig || !secret) return fail(400, 'Missing signature or webhook secret.');

  const raw = await req.text(); // the HMAC covers the exact bytes sent
  if (!verifyRazorpaySignature(raw, sig, secret)) {
    return fail(400, 'Webhook signature verification failed.');
  }
  const event = JSON.parse(raw) as RazorpayEvent;

  const map: Record<string, 'SUCCEEDED' | 'FAILED'> = {
    'payment.captured': 'SUCCEEDED',
    'order.paid': 'SUCCEEDED',
    'payment.failed': 'FAILED',
  };
  const status = map[event.event];
  if (!status) return ok({ ignored: event.event });

  const entity = event.payload?.payment?.entity;
  if (!entity?.order_id) return ok({ ignored: 'no order id' });

  // Match on the Razorpay order id we stored at checkout. Payment events don't
  // reliably carry the order's notes/receipt, and this id is our own record.
  const payment = await db.payment.findUnique({ where: { intentId: entity.order_id } });
  if (!payment) {
    // Not an order payment: it may be a subscription (covers a lost browser callback).
    if (status === 'SUCCEEDED') await activatePaidSubscription(entity.order_id);
    return ok({ received: true });
  }
  if (payment.provider !== 'razorpay') return ok({ ignored: 'no payment record' });

  if (status === 'SUCCEEDED' && (entity.amount !== payment.amount || entity.currency !== payment.currency)) {
    console.error(`[razorpay] amount/currency mismatch for order ${payment.orderId}; not marking paid.`);
    return ok({ ignored: 'amount mismatch' });
  }

  await settleRazorpayPayment(payment.orderId, status, event);

  return ok({ received: true, status });
});

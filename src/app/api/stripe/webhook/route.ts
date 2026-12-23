import { handler, fail, ok } from '@/lib/api';
import { stripeClient } from '@/server/payments/gateway';
import { db } from '@/lib/db';
import { advanceOrder, canTransition } from '@/server/orders/service';
import { notifyOrderEvent } from '@/server/notify';
import type { PaymentStatus } from '@prisma/client';

// Authoritative Stripe payment status (PRD §08 "do not trust frontend payment
// status; use secure server-side verification"). Signature-verified webhook.
export const POST = handler(async (req: Request) => {
  const stripe = stripeClient();
  if (!stripe) return fail(503, 'Stripe is not configured on this server.');

  const sig = req.headers.get('stripe-signature');
  const secret = process.env.STRIPE_WEBHOOK_SECRET;
  if (!sig || !secret) return fail(400, 'Missing signature or webhook secret.');

  const raw = await req.text();
  let event;
  try {
    event = stripe.webhooks.constructEvent(raw, sig, secret);
  } catch (e) {
    return fail(400, `Webhook signature verification failed: ${(e as Error).message}`);
  }

  const map: Record<string, PaymentStatus> = {
    'payment_intent.succeeded': 'SUCCEEDED',
    'payment_intent.payment_failed': 'FAILED',
    'payment_intent.canceled': 'CANCELLED',
  };
  const status = map[event.type];
  if (!status) return ok({ ignored: event.type });

  const intent = event.data.object as { id: string; metadata?: { orderId?: string }; charges?: unknown };
  const orderId = intent.metadata?.orderId;
  if (!orderId) return ok({ ignored: 'no orderId' });

  const payment = await db.payment.findUnique({ where: { orderId } });
  if (!payment) return ok({ ignored: 'no payment record' });

  // Idempotent: don't downgrade a succeeded payment.
  if (payment.status === 'SUCCEEDED' && status !== 'SUCCEEDED') return ok({ ignored: 'already succeeded' });

  await db.payment.update({ where: { orderId }, data: { status, rawEvent: event as unknown as object } });

  if (status === 'SUCCEEDED') {
    const order = await db.order.findUniqueOrThrow({ where: { id: orderId }, select: { status: true } });
    if (canTransition(order.status, 'ARTWORK')) {
      await advanceOrder(orderId, 'ARTWORK', undefined, 'Payment captured (Stripe)');
    }
    await notifyOrderEvent(orderId, 'order.update', 'Payment received', 'paid');
  }

  return ok({ received: true, status });
});

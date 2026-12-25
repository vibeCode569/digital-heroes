import { z } from 'zod';
import { ok, fail, handler } from '@/lib/api';
import { requireVerifiedUser } from '@/server/auth/guard';
import { priceCart, createOrder } from '@/server/orders/service';
import { benefitsFor } from '@/server/tiers/benefits';
import { gateway } from '@/server/payments/gateway';
import { db } from '@/lib/db';

// Checkout (PRD §05/08):
//  1. Recompute the cart server-side (never trust the client's totals).
//  2. Create the order + immutable pricing snapshot against the customer.
//  3. Create a payment intent (Stripe, Razorpay or mock) for the persisted total.
// The client then confirms payment; status becomes authoritative via webhook
// (Stripe), signature verify + webhook (Razorpay) or the confirm route (mock).
const schema = z.object({
  items: z
    .array(
      z.object({
        productId: z.string().min(1),
        selection: z.record(z.string(), z.string()),
        quantity: z.number().int().positive(),
        designId: z.string().optional(),
      }),
    )
    .min(1),
});

export const POST = handler(async (req: Request) => {
  const session = await requireVerifiedUser();
  const body = schema.parse(await req.json());

  // Server-authoritative pricing.
  let cart;
  try {
    cart = await priceCart(body.items, benefitsFor(session.tier).priceDiscountPercent);
  } catch (e) {
    return fail(422, e instanceof Error ? e.message : 'Could not price cart.');
  }

  // Resolve first: a misconfigured provider must not leave an unpayable order.
  const gw = gateway();

  const orderId = await createOrder(session.sub, cart);
  const order = await db.order.findUniqueOrThrow({ where: { id: orderId } });

  const intent = await gw.createIntent({
    orderId,
    amount: order.total,
    currency: order.currency,
    customerEmail: session.email,
  });

  await db.payment.create({
    data: {
      orderId,
      provider: intent.provider,
      intentId: intent.intentId,
      status: 'PENDING',
      amount: order.total,
      currency: order.currency,
    },
  });

  return ok(
    {
      orderId,
      humanId: order.humanId,
      amount: order.total,
      currency: order.currency,
      provider: intent.provider,
      clientSecret: intent.clientSecret,
      publicKey: intent.publicKey,
      email: session.email,
    },
    201,
  );
});

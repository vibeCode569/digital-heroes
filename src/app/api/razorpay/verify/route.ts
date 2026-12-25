import { z } from 'zod';
import { ok, fail, handler } from '@/lib/api';
import { requireOrderOwner } from '@/server/auth/guard';
import { settleRazorpayPayment, verifyRazorpaySignature } from '@/server/payments/razorpay';
import { db } from '@/lib/db';

// Verifies the signature Razorpay Checkout hands back to the browser, so the
// happy path doesn't wait for the webhook. The webhook remains authoritative.
const schema = z.object({
  orderId: z.string().min(1),
  razorpay_payment_id: z.string().min(1),
  razorpay_order_id: z.string().min(1),
  razorpay_signature: z.string().min(1),
});

export const POST = handler(async (req: Request) => {
  const body = schema.parse(await req.json());
  await requireOrderOwner(body.orderId);

  const secret = process.env.RAZORPAY_KEY_SECRET;
  if (!secret) return fail(503, 'Razorpay is not configured on this server.');

  const payment = await db.payment.findUnique({ where: { orderId: body.orderId } });
  if (!payment) return fail(404, 'No payment for this order.');
  if (payment.provider !== 'razorpay') return fail(409, 'This order does not use Razorpay.');

  // The signed order id must be the one created for THIS order, otherwise a
  // signature from a cheaper order could be replayed against a dearer one.
  if (
    payment.intentId !== body.razorpay_order_id ||
    !verifyRazorpaySignature(
      `${payment.intentId}|${body.razorpay_payment_id}`,
      body.razorpay_signature,
      secret,
    )
  ) {
    return fail(400, 'Payment verification failed.');
  }

  await settleRazorpayPayment(body.orderId, 'SUCCEEDED');

  return ok({ status: 'SUCCEEDED' });
});

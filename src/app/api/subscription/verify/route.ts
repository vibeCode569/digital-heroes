import { z } from 'zod';
import { ok, fail, handler } from '@/lib/api';
import { db } from '@/lib/db';
import { requireVerifiedUser } from '@/server/auth/guard';
import { setSessionCookie, signSession } from '@/server/auth/jwt';
import { verifyRazorpaySignature } from '@/server/payments/razorpay';
import { activatePaidSubscription, currentTier } from '@/server/tiers/service';

const schema = z.object({
  razorpay_payment_id: z.string().min(1),
  razorpay_order_id: z.string().min(1),
  razorpay_signature: z.string().min(1),
});

export const POST = handler(async (req: Request) => {
  const session = await requireVerifiedUser();
  const body = schema.parse(await req.json());
  const secret = process.env.RAZORPAY_KEY_SECRET;
  if (!secret) return fail(503, 'Razorpay is not configured on this server.');

  // The signed order id must be the one created for this user's subscription.
  const sub = await db.subscription.findUnique({ where: { userId: session.sub } });
  if (
    !sub?.providerRef ||
    sub.providerRef !== body.razorpay_order_id ||
    !verifyRazorpaySignature(`${sub.providerRef}|${body.razorpay_payment_id}`, body.razorpay_signature, secret)
  ) {
    return fail(400, 'Payment verification failed.');
  }

  await activatePaidSubscription(sub.providerRef);
  const tier = await currentTier(session.sub);
  await setSessionCookie(await signSession({ ...session, tier }));
  return ok({ tier });
});

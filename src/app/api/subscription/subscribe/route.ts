import { ok, fail, handler } from '@/lib/api';
import { db } from '@/lib/db';
import { requireVerifiedUser } from '@/server/auth/guard';
import { setSessionCookie, signSession } from '@/server/auth/jwt';
import { gateway } from '@/server/payments/gateway';
import { SUBSCRIPTION_PLAN } from '@/server/tiers/benefits';
import { activateManually } from '@/server/tiers/service';

// How long an unpaid Razorpay order is reused before a fresh one is made.
const REUSE_MS = 60 * 60 * 1000;

// One payment buys one period; nothing renews automatically. Real recurring
// billing (Razorpay Subscriptions / Stripe Billing) is the production upgrade.
export const POST = handler(async () => {
  const session = await requireVerifiedUser();
  const sub = await db.subscription.findUnique({ where: { userId: session.sub } });
  const activated = async () => {
    await setSessionCookie(await signSession({ ...session, tier: 'SUBSCRIBED' }));
    return ok({ status: 'active' as const });
  };

  if (session.tier === 'SUBSCRIBED') {
    // Cancelled but still inside the paid period: resume without charging.
    if (sub?.status === 'cancelled') {
      await db.subscription.update({ where: { userId: session.sub }, data: { status: 'active', cancelledAt: null } });
    }
    return activated(); // otherwise already active: nothing to do
  }

  const gw = gateway();
  if (gw.name === 'mock') {
    await activateManually(session.sub);
    return activated();
  }
  // The checkout page can't collect a Stripe payment yet, so don't pretend.
  if (gw.name === 'stripe') return fail(501, 'Online subscription is not available yet. Please contact us.');

  const { amount, currency } = SUBSCRIPTION_PLAN;
  const reusable =
    sub?.status === 'pending' && sub.providerRef && Date.now() - sub.startedAt.getTime() < REUSE_MS;
  let providerRef = reusable ? sub.providerRef! : '';
  let publicKey = process.env.RAZORPAY_KEY_ID ?? '';

  if (!reusable) {
    const intent = await gw.createIntent({
      orderId: `sub_${session.sub.slice(-12)}_${Date.now()}`, // receipt, max 40 chars
      amount,
      currency,
      customerEmail: session.email,
    });
    providerRef = intent.intentId;
    publicKey = intent.publicKey;
    const data = { status: 'pending', provider: 'razorpay', providerRef, startedAt: new Date() };
    await db.subscription.upsert({
      where: { userId: session.sub },
      create: { userId: session.sub, ...data },
      update: data,
    });
  }

  return ok({ status: 'payment_required' as const, publicKey, providerRef, amount, currency, email: session.email });
});

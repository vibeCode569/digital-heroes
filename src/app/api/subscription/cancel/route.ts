import { ok, handler } from '@/lib/api';
import { db } from '@/lib/db';
import { requireVerifiedUser } from '@/server/auth/guard';
import { setSessionCookie, signSession } from '@/server/auth/jwt';

// Cancels at period end: benefits last for the time already paid for. An
// open-ended (admin-granted) subscription has no period, so it ends at once.
export const POST = handler(async () => {
  const session = await requireVerifiedUser();
  const sub = await db.subscription.findUnique({ where: { userId: session.sub } });
  if (session.tier !== 'SUBSCRIBED' || !sub) return ok({ status: 'none', endsAt: null });
  if (sub.status === 'cancelled') return ok({ status: 'cancelled', endsAt: sub.currentPeriodEnd });

  const now = new Date();
  const endsAt = sub.currentPeriodEnd ?? now;
  await db.subscription.update({
    where: { userId: session.sub },
    data: { status: 'cancelled', cancelledAt: now, currentPeriodEnd: endsAt },
  });
  if (endsAt <= now) {
    await db.user.update({ where: { id: session.sub }, data: { tier: 'PUBLIC' } });
    await setSessionCookie(await signSession({ ...session, tier: 'PUBLIC' }));
  }
  return ok({ status: 'cancelled', endsAt });
});

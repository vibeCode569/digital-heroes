// Subscription state changes. Tier is always read from the database, never
// trusted from the client or a possibly stale session token.

import { db } from '@/lib/db';
import { effectiveTier, SUBSCRIPTION_PLAN, type CustomerTier } from './benefits';

export async function currentTier(userId: string): Promise<CustomerTier> {
  const user = await db.user.findUnique({
    where: { id: userId },
    select: { tier: true, active: true, subscription: { select: { currentPeriodEnd: true } } },
  });
  return user?.active ? effectiveTier(user) : 'PUBLIC';
}

function periodEnd(from: Date): Date {
  return new Date(from.getTime() + SUBSCRIPTION_PLAN.periodDays * 24 * 60 * 60 * 1000);
}

/** Activate without a payment provider (mock gateway / development). */
export async function activateManually(userId: string): Promise<void> {
  const now = new Date();
  const data = {
    status: 'active', provider: 'manual', providerRef: null,
    startedAt: now, currentPeriodEnd: periodEnd(now), cancelledAt: null,
  };
  await db.$transaction([
    db.subscription.upsert({ where: { userId }, create: { userId, ...data }, update: data }),
    db.user.update({ where: { id: userId }, data: { tier: 'SUBSCRIBED' } }),
  ]);
}

/**
 * Activate the pending subscription a verified payment was made for. Idempotent:
 * only a `pending` row changes, so the verify route and webhook can both call it.
 */
export async function activatePaidSubscription(providerRef: string): Promise<void> {
  const now = new Date();
  await db.$transaction(async (tx: any) => {
    const sub = await tx.subscription.findFirst({ where: { provider: 'razorpay', providerRef } });
    if (!sub) return;
    const claimed = await tx.subscription.updateMany({
      where: { id: sub.id, providerRef, status: 'pending' },
      data: { status: 'active', startedAt: now, currentPeriodEnd: periodEnd(now), cancelledAt: null },
    });
    if (claimed.count === 1) {
      await tx.user.update({ where: { id: sub.userId }, data: { tier: 'SUBSCRIBED' } });
    }
  });
}

/** Admin override. A grant is open-ended; a removal takes effect immediately. */
export async function setTierByAdmin(userId: string, tier: CustomerTier): Promise<void> {
  const now = new Date();
  if (tier === 'SUBSCRIBED') {
    const data = { status: 'active', provider: 'manual', providerRef: null, currentPeriodEnd: null, cancelledAt: null };
    await db.subscription.upsert({ where: { userId }, create: { userId, ...data }, update: data });
  } else {
    await db.subscription.updateMany({
      where: { userId },
      data: { status: 'cancelled', cancelledAt: now, currentPeriodEnd: now },
    });
  }
  await db.user.update({ where: { id: userId }, data: { tier } });
}

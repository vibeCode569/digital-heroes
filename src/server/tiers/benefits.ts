// Customer tiers: the single source of truth for what each one gets. Pure data
// and pure functions. EVERY VALUE HERE IS A DEMO DEFAULT awaiting business
// confirmation. A subscription only adds benefits; it never gates ordering.

export type CustomerTier = 'PUBLIC' | 'SUBSCRIBED';

export interface TierBenefits {
  priceDiscountPercent: number; // a fraction (0.05 = 5%) off each order's net, before VAT
  maxSavedDesigns: number; // drafts not yet used in an order or proof
  priorityProduction: boolean; // sorts first in the admin queue
  freeProofRevisions: number; // shown to the customer; not yet enforced
}

export const BENEFITS: Record<CustomerTier, TierBenefits> = {
  PUBLIC: { priceDiscountPercent: 0, maxSavedDesigns: 5, priorityProduction: false, freeProofRevisions: 2 }, // DEMO
  SUBSCRIBED: { priceDiscountPercent: 0.05, maxSavedDesigns: 100, priorityProduction: true, freeProofRevisions: 10 }, // DEMO
};

/** One payment buys one period. There is no automatic renewal. DEMO price. */
export const SUBSCRIPTION_PLAN = { amount: 999, currency: 'GBP', periodDays: 30 };

export function benefitsFor(tier: CustomerTier): TierBenefits {
  return BENEFITS[tier];
}

export function canSaveAnotherDesign(count: number, tier: CustomerTier): boolean {
  return count < BENEFITS[tier].maxSavedDesigns;
}

/**
 * The tier that applies right now. No scheduler downgrades lapsed accounts, so
 * an ended period is detected on read. A null end means open-ended (set by an admin).
 */
export function effectiveTier(
  user: { tier: CustomerTier; subscription?: { currentPeriodEnd: Date | null } | null },
  now: Date = new Date(),
): CustomerTier {
  if (user.tier !== 'SUBSCRIBED') return 'PUBLIC';
  const end = user.subscription?.currentPeriodEnd;
  return end && end <= now ? 'PUBLIC' : 'SUBSCRIBED';
}

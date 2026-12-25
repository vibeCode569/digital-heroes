import Link from 'next/link';
import { getSession } from '@/server/auth/jwt';
import { money } from '@/lib/format';
import { SubscribeButton } from '@/components/SubscribeButton';
import { gateway } from '@/server/payments/gateway';
import { BENEFITS, SUBSCRIPTION_PLAN, type CustomerTier, type TierBenefits } from '@/server/tiers/benefits';
import { currentTier } from '@/server/tiers/service';

export const dynamic = 'force-dynamic';

const PLANS: { tier: CustomerTier; name: string; price: string; note: string }[] = [
  { tier: 'PUBLIC', name: 'Public', price: 'Free', note: 'Pay per order.' },
  {
    tier: 'SUBSCRIBED',
    name: 'Subscribed',
    price: money(SUBSCRIPTION_PLAN.amount, SUBSCRIPTION_PLAN.currency),
    note: `For ${SUBSCRIPTION_PLAN.periodDays} days, plus your orders. Does not renew automatically.`,
  },
];

function features(b: TierBenefits): string[] {
  return [
    'Configure, design, proof, order and reorder',
    b.priceDiscountPercent > 0
      ? `${Math.round(b.priceDiscountPercent * 100)}% off every order, before VAT`
      : 'Standard pricing with volume discounts',
    `${b.maxSavedDesigns} saved design drafts`,
    `${b.freeProofRevisions} proof revisions included`,
    b.priorityProduction ? 'Priority in the production queue' : 'Standard production queue',
  ];
}

export default async function PricingPage() {
  const session = await getSession();
  const tier = session ? await currentTier(session.sub) : null;
  let needsScript = false;
  try {
    needsScript = gateway().name === 'razorpay';
  } catch {
    // A misconfigured provider is reported when they press Subscribe.
  }

  return (
    <div className="mx-auto max-w-4xl px-4 py-10">
      <p className="label">§ Plans</p>
      <h1 className="mt-3 text-3xl font-bold">Order any time. Subscribe for extras.</h1>
      <p className="mt-2 text-muted">
        No subscription is needed to order. <span className="pill border-line">Demo values</span>
      </p>
      <div className="mt-8 grid gap-4 sm:grid-cols-2">
        {PLANS.map((p) => (
          <section key={p.tier} className="card flex flex-col p-6">
            <div className="flex items-center justify-between">
              <h2 className="label">{p.name}</h2>
              {tier === p.tier && <span className="pill border-accent text-accent">Your plan</span>}
            </div>
            <p className="mt-3 font-display text-3xl font-bold">{p.price}</p>
            <p className="mt-1 text-sm text-muted">{p.note}</p>
            <ul className="mt-5 flex-1 space-y-2 text-sm">
              {features(BENEFITS[p.tier]).map((f) => <li key={f}>✓ {f}</li>)}
            </ul>
            <div className="mt-6">
              {!session && (
                <Link href={p.tier === 'PUBLIC' ? '/register' : '/login'} className="btn-accent w-full">
                  {p.tier === 'PUBLIC' ? 'Get started' : 'Sign in to subscribe'}
                </Link>
              )}
              {session && p.tier === 'SUBSCRIBED' && tier === 'PUBLIC' && <SubscribeButton needsScript={needsScript} />}
              {session && tier === p.tier && <Link href="/dashboard" className="btn-ghost w-full">Go to dashboard</Link>}
            </div>
          </section>
        ))}
      </div>
    </div>
  );
}

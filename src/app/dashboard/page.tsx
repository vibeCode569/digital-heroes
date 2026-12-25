import Link from 'next/link';
import { redirect } from 'next/navigation';
import { getSession } from '@/server/auth/jwt';
import { db } from '@/lib/db';
import { money } from '@/lib/format';
import { ReorderButton } from '@/components/ReorderButton';
import { ResendVerification } from '@/components/ResendVerification';
import { mailConfigured } from '@/server/notify';
import { SubscribeButton } from '@/components/SubscribeButton';
import { CancelSubscriptionButton } from '@/components/CancelSubscriptionButton';
import { DeleteDesignButton } from '@/components/DeleteDesignButton';
import { BENEFITS, effectiveTier } from '@/server/tiers/benefits';
import { gateway } from '@/server/payments/gateway';

export const dynamic = 'force-dynamic';

const STATUS_COLORS: Record<string, string> = {
  QUOTE: 'bg-gray-100 text-gray-700',
  ORDER: 'bg-blue-50 text-blue-700',
  ARTWORK: 'bg-amber-50 text-amber-700',
  PROOF: 'bg-purple-50 text-purple-700',
  PRODUCTION: 'bg-accent/10 text-accent-600',
  COMPLETED: 'bg-green-50 text-green-700',
  CANCELLED: 'bg-red-50 text-red-700',
};

export default async function DashboardPage() {
  const session = await getSession();
  if (!session) redirect('/login');
  if (session.role === 'ADMIN') redirect('/admin');

  const [account, orders, designs] = await Promise.all([
    db.user.findUnique({
      where: { id: session.sub },
      select: { emailVerified: true, tier: true, subscription: true },
    }),
    db.order.findMany({
      where: { userId: session.sub },
      orderBy: { createdAt: 'desc' },
      include: {
        items: { include: { product: { select: { name: true } } } },
        payment: { select: { status: true } },
        proofs: { where: { isCurrent: true }, select: { version: true, status: true } },
      },
    }),
    db.design.findMany({
      where: { userId: session.sub },
      orderBy: { updatedAt: 'desc' },
      include: { template: { select: { name: true } }, _count: { select: { orderItems: true, proofs: true } } },
    }),
  ]);

  const tier = account ? effectiveTier(account) : 'PUBLIC';
  const subscription = account?.subscription;
  const until = subscription?.currentPeriodEnd?.toLocaleDateString('en-GB');
  let needsScript = false;
  try {
    needsScript = gateway().name === 'razorpay';
  } catch {
    // Reported when they press the button.
  }
  const drafts = designs.filter((d) => d._count.orderItems === 0 && d._count.proofs === 0).length;

  return (
    <div className="mx-auto max-w-5xl px-4 py-10">
      <h1 className="text-3xl font-bold">Your dashboard</h1>
      <p className="mt-1 text-muted">Signed in as {session.email}</p>

      <div className="card mt-4 flex flex-wrap items-center justify-between gap-3 p-4">
        <div className="flex flex-wrap items-center gap-3 text-sm">
          <span className="pill border-accent text-accent">{tier === 'SUBSCRIBED' ? 'Subscribed' : 'Public'}</span>
          {tier === 'SUBSCRIBED' ? (
            <span className="text-muted">
              {subscription?.status === 'cancelled'
                ? `Cancelled. Benefits end on ${until}.`
                : until ? `Active until ${until}. It does not renew automatically.` : 'Active.'}
            </span>
          ) : (
            <span className="text-muted">
              Subscribers get {Math.round(BENEFITS.SUBSCRIBED.priceDiscountPercent * 100)}% off and priority production.
            </span>
          )}
        </div>
        {tier === 'PUBLIC' && <Link href="/pricing" className="btn-accent">See plans</Link>}
        {tier === 'SUBSCRIBED' && subscription?.status === 'cancelled' && (
          <SubscribeButton label="Resume subscription" needsScript={needsScript} />
        )}
        {tier === 'SUBSCRIBED' && subscription?.status === 'active' && <CancelSubscriptionButton />}
      </div>

      {mailConfigured() && account && !account.emailVerified && (
        <div className="mt-4 rounded-lg bg-amber-50 p-4 text-sm text-amber-800">
          <p className="mb-2">Your email is unverified. Verify it to place orders.</p>
          <ResendVerification />
        </div>
      )}

      {/* Orders / history + status */}
      <section className="mt-8">
        <h2 className="text-xl font-semibold">Order history</h2>
        {orders.length === 0 ? (
          <div className="card mt-4 p-8 text-center text-muted">
            No orders yet. <Link href="/" className="text-accent hover:underline">Browse products →</Link>
          </div>
        ) : (
          <div className="mt-4 space-y-3">
            {orders.map((o) => (
              <div key={o.id} className="card flex flex-wrap items-center justify-between gap-4 p-4">
                <div>
                  <div className="flex items-center gap-2">
                    <Link href={`/dashboard/orders/${o.id}`} className="font-semibold hover:text-accent">{o.humanId}</Link>
                    <span className={`pill ${STATUS_COLORS[o.status] ?? ''}`}>{o.status}</span>
                    {o.proofs[0] && <span className="pill border-line">Proof v{o.proofs[0].version}: {o.proofs[0].status.replace('_', ' ').toLowerCase()}</span>}
                  </div>
                  <p className="mt-1 text-sm text-muted">{o.items.map((i: any) => `${i.quantity}× ${i.product.name}`).join(', ')}</p>
                </div>
                <div className="flex items-center gap-3">
                  <span className="font-display text-lg font-bold">{money(o.total)}</span>
                  <Link href={`/dashboard/orders/${o.id}`} className="btn-ghost">Open</Link>
                  <ReorderButton orderId={o.id} />
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Saved design library */}
      <section className="mt-10">
        <h2 className="text-xl font-semibold">Saved designs</h2>
        <p className="mt-1 text-sm text-muted">
          {drafts} of {BENEFITS[tier].maxSavedDesigns} draft slots used. Designs on orders or proofs don&apos;t count.
        </p>
        {designs.length === 0 ? (
          <p className="mt-3 text-sm text-muted">No saved designs yet. Open a product&apos;s designer to create one.</p>
        ) : (
          <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {designs.map((d) => (
              <div key={d.id} className="card p-4">
                <div className="label">{d.template?.name ?? d.source}</div>
                <div className="mt-1 font-semibold">{d.name}</div>
                <p className="mt-1 text-xs text-muted">
                  {d.config && typeof d.config === 'object'
                    ? Object.entries(d.config as Record<string, unknown>).slice(0, 2).map(([k, v]) => `${k}: ${String(v)}`).join(' · ')
                    : 'Saved configuration'}
                </p>
                {d._count.orderItems === 0 && d._count.proofs === 0 && <DeleteDesignButton designId={d.id} name={d.name} />}
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}

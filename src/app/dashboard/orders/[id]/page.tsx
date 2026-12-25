import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { getSession } from '@/server/auth/jwt';
import { redirectIfUnverified } from '@/server/auth/pageGate';
import { db } from '@/lib/db';
import { money } from '@/lib/format';
import { ProofPanel } from '@/components/ProofPanel';
import { benefitsFor } from '@/server/tiers/benefits';
import { currentTier } from '@/server/tiers/service';

export const dynamic = 'force-dynamic';

export default async function OrderDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const session = await getSession();
  if (!session) redirect('/login');
  await redirectIfUnverified(session);
  const { id } = await params;

  const order = await db.order.findUnique({
    where: { id },
    include: {
      items: { include: { product: { select: { name: true, slug: true } } } },
      payment: true,
      proofs: { orderBy: { version: 'asc' }, include: { events: { orderBy: { createdAt: 'asc' } } } },
      statusHistory: { orderBy: { createdAt: 'asc' } },
      invoice: true,
    },
  });
  // Ownership check — customer can only see their own order (never production files).
  if (!order || (session.role !== 'ADMIN' && order.userId !== session.sub)) notFound();

  const revisionsIncluded = benefitsFor(await currentTier(order.userId)).freeProofRevisions;
  const revisionsUsed = order.proofs
    .flatMap((p: any) => p.events)
    .filter((e: any) => e.type === 'REVISION_REQUESTED').length;

  return (
    <div className="mx-auto max-w-4xl px-4 py-10">
      <Link href="/dashboard" className="label hover:text-accent">← Dashboard</Link>
      <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-3xl font-bold">{order.humanId}</h1>
        <span className="pill border-line">{order.status}</span>
      </div>

      <div className="mt-8 grid gap-8 md:grid-cols-[1fr_300px]">
        <div className="space-y-8">
          {/* Items */}
          <section className="card p-5">
            <h2 className="label">Items</h2>
            <ul className="mt-3 divide-y divide-line">
              {order.items.map((it: any) => (
                <li key={it.id} className="flex justify-between py-2 text-sm">
                  <span>{it.quantity}× <Link href={`/products/${it.product.slug}`} className="hover:text-accent">{it.product.name}</Link></span>
                  <span className="font-mono">{money(it.lineTotal)}</span>
                </li>
              ))}
            </ul>
          </section>

          {/* Proofs + approval (PRD §08) */}
          <section className="card p-5">
            <h2 className="label mb-3">Proofs &amp; approval</h2>
            {/* TODO: enforce the revision allowance (and price extra ones) once agreed. */}
            <p className="mb-3 text-xs text-muted">
              Revisions used: {revisionsUsed} of {revisionsIncluded} included in the plan.
            </p>
            <ProofPanel orderId={order.id} proofs={order.proofs.map((p: any) => ({
              version: p.version, status: p.status, isCurrent: p.isCurrent,
              events: p.events.map((e: any) => ({ type: e.type, comment: e.comment, createdAt: e.createdAt.toISOString() })),
            }))} />
          </section>

          {/* Status timeline */}
          <section className="card p-5">
            <h2 className="label mb-3">Progress</h2>
            <ol className="space-y-2 text-sm">
              {order.statusHistory.map((s: any) => (
                <li key={s.id} className="flex items-center gap-3 text-muted">
                  <span className="h-2 w-2 rounded-full bg-accent" />
                  <span>{s.to}{s.note ? ` — ${s.note}` : ''}</span>
                  <span className="ml-auto text-xs">{new Date(s.createdAt).toLocaleString()}</span>
                </li>
              ))}
            </ol>
          </section>
        </div>

        {/* Summary */}
        <aside className="card h-fit p-5">
          <h2 className="label">Summary</h2>
          <dl className="mt-3 space-y-1 text-sm">
            <Row k="Subtotal (ex VAT)" v={money(order.subtotal)} />
            {order.discount > 0 && <Row k="Discount" v={`−${money(order.discount)}`} />}
            <Row k="VAT" v={money(order.vat)} />
            <div className="my-2 border-t border-line" />
            <Row k="Total" v={money(order.total)} bold />
          </dl>
          <div className="mt-4 text-sm">
            <span className="label">Payment</span>
            <p className="mt-1">{order.payment?.status ?? 'No payment'}</p>
          </div>
          {order.invoice && (
            <p className="mt-4 text-xs text-muted">Invoice {order.invoice.number}</p>
          )}
          <p className="mt-4 text-xs text-muted">Production files are never shown here — they are internal to the print team.</p>
        </aside>
      </div>
    </div>
  );
}

function Row({ k, v, bold }: { k: string; v: string; bold?: boolean }) {
  return (
    <div className="flex justify-between">
      <dt className="text-muted">{k}</dt>
      <dd className={`font-mono ${bold ? 'font-bold text-base' : ''}`}>{v}</dd>
    </div>
  );
}

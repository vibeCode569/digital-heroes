'use client';
import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { api, money } from '@/lib/client';

interface CheckoutResult {
  orderId: string; humanId: string; amount: number; currency: string;
  provider: 'stripe' | 'mock'; clientSecret: string;
}

export default function CheckoutPage() {
  const router = useRouter();
  const [cart, setCart] = useState<{ items: { productId: string; selection: Record<string, string>; quantity: number }[] } | null>(null);
  const [checkout, setCheckout] = useState<CheckoutResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<string | null>(null);

  useEffect(() => {
    const raw = typeof window !== 'undefined' ? sessionStorage.getItem('dh_cart') : null;
    if (raw) setCart(JSON.parse(raw));
  }, []);

  async function createOrder() {
    if (!cart) return;
    setBusy(true); setError(null);
    try {
      const r = await api<CheckoutResult>('/api/checkout', { method: 'POST', body: JSON.stringify(cart) });
      setCheckout(r);
    } catch (e) {
      const msg = e instanceof Error ? e.message : 'Checkout failed.';
      if (msg.includes('Authentication')) { router.push('/login'); return; }
      setError(msg);
    } finally {
      setBusy(false);
    }
  }

  async function pay(outcome: 'success' | 'fail' | 'cancel') {
    if (!checkout) return;
    setBusy(true); setError(null);
    try {
      const r = await api<{ status: string }>('/api/checkout/confirm', {
        method: 'POST',
        body: JSON.stringify({ orderId: checkout.orderId, outcome }),
      });
      if (r.status === 'SUCCEEDED') {
        sessionStorage.removeItem('dh_cart');
        setDone(checkout.orderId);
      } else {
        setError(`Payment ${r.status.toLowerCase()}. You can try again.`);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Payment failed.');
    } finally {
      setBusy(false);
    }
  }

  if (done) {
    return (
      <div className="mx-auto max-w-lg px-4 py-20 text-center">
        <div className="mx-auto grid h-14 w-14 place-items-center rounded-full bg-pine text-white">✓</div>
        <h1 className="mt-5 text-2xl font-bold">Order placed</h1>
        <p className="mt-2 text-muted">Your order is confirmed and moving into the artwork stage.</p>
        <div className="mt-6 flex justify-center gap-3">
          <button onClick={() => router.push(`/dashboard/orders/${done}`)} className="btn-accent">View order</button>
          <button onClick={() => router.push('/dashboard')} className="btn-ghost">Dashboard</button>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-lg px-4 py-10">
      <h1 className="text-3xl font-bold">Checkout</h1>
      {!cart && <p className="mt-6 text-muted">Your cart is empty. Configure a product first.</p>}
      {error && <p className="mt-4 rounded-lg bg-red-50 p-3 text-sm text-red-700">{error}</p>}

      {cart && !checkout && (
        <div className="card mt-6 p-5">
          <p className="text-sm text-muted">
            {cart.items.length} configured item{cart.items.length === 1 ? '' : 's'}. We&apos;ll confirm the exact
            VAT-inclusive total — priced server-side — before you pay.
          </p>
          <button onClick={createOrder} disabled={busy} className="btn-accent mt-5 w-full">
            {busy ? 'Preparing…' : 'Review & confirm total'}
          </button>
        </div>
      )}

      {checkout && (
        <div className="card mt-6 p-5">
          <div className="flex items-baseline justify-between">
            <span className="label">Order {checkout.humanId}</span>
            <span className="font-display text-2xl font-bold">{money(checkout.amount, checkout.currency)}</span>
          </div>
          <p className="mt-1 text-xs text-muted">Total includes VAT. Confirmed server-side.</p>

          {checkout.provider === 'mock' ? (
            <div className="mt-5">
              <p className="label mb-2">Test payment (no Stripe key configured)</p>
              <div className="grid grid-cols-3 gap-2">
                <button onClick={() => pay('success')} disabled={busy} className="btn-accent">Pay ✓</button>
                <button onClick={() => pay('fail')} disabled={busy} className="btn-ghost">Fail</button>
                <button onClick={() => pay('cancel')} disabled={busy} className="btn-ghost">Cancel</button>
              </div>
              <p className="mt-3 text-xs text-muted">
                With a Stripe test key configured, this panel is replaced by Stripe Elements and status is confirmed by webhook.
              </p>
            </div>
          ) : (
            <div className="mt-5 text-sm text-muted">
              Stripe is configured. Complete payment with Stripe Elements (client secret issued). Final status is set by the
              server webhook.
            </div>
          )}
        </div>
      )}
    </div>
  );
}

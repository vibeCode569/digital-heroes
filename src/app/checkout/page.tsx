'use client';
import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import Script from 'next/script';
import { api, money } from '@/lib/client';
import { RAZORPAY_SCRIPT, type RazorpayResponse } from '@/lib/razorpayCheckout';

interface CheckoutResult {
  orderId: string; humanId: string; amount: number; currency: string;
  provider: 'stripe' | 'razorpay' | 'mock'; clientSecret: string;
  publicKey: string; email: string;
}

export default function CheckoutPage() {
  const router = useRouter();
  const [cart, setCart] = useState<{ items: { productId: string; selection: Record<string, string>; quantity: number }[] } | null>(null);
  const [checkout, setCheckout] = useState<CheckoutResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<string | null>(null);
  const [scriptReady, setScriptReady] = useState(false);
  // Set once Razorpay reports payment, to block a second charge.
  const [submitted, setSubmitted] = useState(false);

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

  async function verifyRazorpay(orderId: string, response: RazorpayResponse) {
    try {
      await api('/api/razorpay/verify', {
        method: 'POST',
        body: JSON.stringify({ orderId, ...response }),
      });
      sessionStorage.removeItem('dh_cart');
      setDone(orderId);
    } catch {
      sessionStorage.removeItem('dh_cart');
      setError(
        'Your payment was submitted but we could not confirm it yet. Please do not pay again; check the order status on your dashboard.',
      );
    } finally {
      setBusy(false);
    }
  }

  function payWithRazorpay() {
    if (!checkout || !window.Razorpay) return;
    setBusy(true); setError(null);
    const rzp = new window.Razorpay({
      key: checkout.publicKey,
      order_id: checkout.clientSecret,
      amount: checkout.amount,
      currency: checkout.currency,
      name: 'Digital Heroes',
      description: `Order ${checkout.humanId}`,
      prefill: { email: checkout.email },
      handler: (response: RazorpayResponse) => {
        setSubmitted(true);
        setError(null);
        void verifyRazorpay(checkout.orderId, response);
      },
      modal: {
        ondismiss: () => {
          setBusy(false);
          setError((prev) => prev ?? 'Payment window closed. You have not been charged; you can try again.');
        },
      },
    });
    rzp.on('payment.failed', (r) => {
      setError(`Payment failed: ${r.error?.description ?? 'please try another method.'}`);
    });
    rzp.open();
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
              <p className="label mb-2">Test payment (mock gateway)</p>
              <div className="grid grid-cols-3 gap-2">
                <button onClick={() => pay('success')} disabled={busy} className="btn-accent">Pay ✓</button>
                <button onClick={() => pay('fail')} disabled={busy} className="btn-ghost">Fail</button>
                <button onClick={() => pay('cancel')} disabled={busy} className="btn-ghost">Cancel</button>
              </div>
              <p className="mt-3 text-xs text-muted">
                With a Stripe test key configured, this panel is replaced by Stripe Elements and status is confirmed by webhook.
              </p>
            </div>
          ) : checkout.provider === 'razorpay' ? (
            <div className="mt-5">
              <Script
                src={RAZORPAY_SCRIPT}
                strategy="lazyOnload"
                onReady={() => setScriptReady(true)}
                onError={() => setError('Could not load Razorpay. Check your connection and reload the page.')}
              />
              {submitted ? (
                <button onClick={() => router.push(`/dashboard/orders/${checkout.orderId}`)} className="btn-ghost w-full">
                  {busy ? 'Confirming payment…' : 'View order'}
                </button>
              ) : (
                <button onClick={payWithRazorpay} disabled={busy || !scriptReady} className="btn-accent w-full">
                  {scriptReady ? 'Pay with Razorpay' : 'Loading payment…'}
                </button>
              )}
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

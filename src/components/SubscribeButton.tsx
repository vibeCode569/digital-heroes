'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import Script from 'next/script';
import { api } from '@/lib/client';
import { RAZORPAY_SCRIPT, type RazorpayResponse } from '@/lib/razorpayCheckout';

type SubscribeResult =
  | { status: 'active' }
  | { status: 'payment_required'; publicKey: string; providerRef: string; amount: number; currency: string; email: string };

export function SubscribeButton({ label = 'Subscribe', needsScript }: { label?: string; needsScript: boolean }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [scriptReady, setScriptReady] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function fail(e: unknown) {
    setError(e instanceof Error ? e.message : 'Could not subscribe.');
    setBusy(false);
  }

  async function subscribe() {
    setBusy(true); setError(null);
    try {
      const r = await api<SubscribeResult>('/api/subscription/subscribe', { method: 'POST' });
      if (r.status === 'active') { setBusy(false); router.refresh(); return; }
      if (!window.Razorpay) throw new Error('Payment could not load. Reload the page and try again.');

      const rzp = new window.Razorpay({
        key: r.publicKey,
        order_id: r.providerRef,
        amount: r.amount,
        currency: r.currency,
        name: 'Digital Heroes',
        description: 'Subscription',
        prefill: { email: r.email },
        handler: (response: RazorpayResponse) => {
          api('/api/subscription/verify', { method: 'POST', body: JSON.stringify(response) })
            .then(() => { setBusy(false); router.refresh(); })
            .catch(() => {
              setError('Your payment was submitted but not yet confirmed. Please do not pay again; check your dashboard shortly.');
            });
        },
        modal: { ondismiss: () => setBusy(false) },
      });
      rzp.on('payment.failed', (f) => setError(`Payment failed: ${f.error?.description ?? 'try another method.'}`));
      rzp.open();
    } catch (e) {
      fail(e);
    }
  }

  return (
    <div>
      {needsScript && <Script src={RAZORPAY_SCRIPT} strategy="lazyOnload" onReady={() => setScriptReady(true)} />}
      <button onClick={subscribe} disabled={busy || (needsScript && !scriptReady)} className="btn-accent w-full">
        {busy ? 'Please wait…' : label}
      </button>
      {error && <p className="mt-2 text-sm text-red-700">{error}</p>}
    </div>
  );
}

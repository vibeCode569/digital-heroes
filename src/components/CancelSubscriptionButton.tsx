'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { api } from '@/lib/client';

export function CancelSubscriptionButton() {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function cancel() {
    if (!window.confirm('Cancel your subscription?')) return;
    setBusy(true); setError(null);
    try {
      await api('/api/subscription/cancel', { method: 'POST' });
      router.refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not cancel.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <span>
      <button onClick={cancel} disabled={busy} className="btn-ghost">{busy ? '…' : 'Cancel subscription'}</button>
      {error && <span className="ml-2 text-sm text-red-700">{error}</span>}
    </span>
  );
}

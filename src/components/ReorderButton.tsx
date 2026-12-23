'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { api } from '@/lib/client';

export function ReorderButton({ orderId }: { orderId: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  async function reorder() {
    setBusy(true); setMsg(null);
    try {
      const r = await api<{ orderId: string; problems?: string[] }>('/api/reorder', {
        method: 'POST', body: JSON.stringify({ orderId }),
      });
      if (r.problems?.length) setMsg(r.problems.join(' '));
      router.push(`/dashboard/orders/${r.orderId}`);
      router.refresh();
    } catch (e) {
      setMsg(e instanceof Error ? e.message : 'Could not reorder.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <span className="inline-flex flex-col items-end">
      <button onClick={reorder} disabled={busy} className="btn-pine">{busy ? '…' : 'Reorder'}</button>
      {msg && <span className="mt-1 max-w-[200px] text-right text-xs text-red-600">{msg}</span>}
    </span>
  );
}

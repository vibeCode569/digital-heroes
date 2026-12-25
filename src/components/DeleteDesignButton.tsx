'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { api } from '@/lib/client';

export function DeleteDesignButton({ designId, name }: { designId: string; name: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function remove() {
    if (!window.confirm(`Delete the design "${name}"? This cannot be undone.`)) return;
    setBusy(true); setError(null);
    try {
      await api(`/api/designs/${designId}`, { method: 'DELETE' });
      router.refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not delete.');
      setBusy(false);
    }
  }

  return (
    <div className="mt-2">
      <button onClick={remove} disabled={busy} className="text-xs text-muted underline">{busy ? '…' : 'Delete'}</button>
      {error && <span className="ml-2 text-xs text-red-700">{error}</span>}
    </div>
  );
}

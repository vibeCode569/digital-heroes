'use client';
import { useState } from 'react';
import { api } from '@/lib/client';

/** Resend button. With no `email`, resends for the signed-in account. */
export function ResendVerification({ email }: { email?: string }) {
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ ok: boolean; text: string } | null>(null);

  async function resend() {
    setBusy(true); setResult(null);
    try {
      const r = await api<{ message: string }>('/api/auth/resend-verification', {
        method: 'POST',
        body: JSON.stringify(email === undefined ? {} : { email }),
      });
      setResult({ ok: true, text: r.message });
    } catch (e) {
      setResult({ ok: false, text: e instanceof Error ? e.message : 'Could not resend.' });
    } finally {
      setBusy(false);
    }
  }

  return (
    <span className="inline-flex flex-wrap items-center gap-2">
      <button type="button" onClick={resend} disabled={busy || email === ''} className="btn-ghost">
        {busy ? 'Sending…' : 'Resend verification email'}
      </button>
      {result && <span className={`text-sm ${result.ok ? 'text-muted' : 'text-red-700'}`}>{result.text}</span>}
    </span>
  );
}

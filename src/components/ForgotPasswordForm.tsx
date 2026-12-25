'use client';
import { useState } from 'react';
import Link from 'next/link';
import { api } from '@/lib/client';

export function ForgotPasswordForm() {
  const [email, setEmail] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true); setError(null);
    try {
      const r = await api<{ message: string }>('/api/auth/forgot-password', {
        method: 'POST', body: JSON.stringify({ email }),
      });
      setMessage(r.message);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Something went wrong.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="card mx-auto mt-16 max-w-sm p-6">
      <h1 className="text-2xl font-bold">Forgot password</h1>
      {error && <p className="mt-3 rounded-lg bg-red-50 p-3 text-sm text-red-700">{error}</p>}
      {message ? (
        <p className="mt-4 text-sm text-muted">{message}</p>
      ) : (
        <>
          <label className="mt-4 block">
            <span className="label">Email</span>
            <input type="email" required className="field mt-1" value={email} onChange={(e) => setEmail(e.target.value)} />
          </label>
          <button disabled={busy} className="btn-accent mt-6 w-full">{busy ? 'Please wait…' : 'Send reset link'}</button>
        </>
      )}
      <p className="mt-4 text-center text-sm text-muted">
        <Link href="/login" className="text-accent hover:underline">Back to sign in</Link>
      </p>
    </form>
  );
}

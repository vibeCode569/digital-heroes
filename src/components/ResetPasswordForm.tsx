'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { api } from '@/lib/client';

export function ResetPasswordForm({ token }: { token: string }) {
  const router = useRouter();
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState<string | null>(token ? null : 'This reset link is invalid.');

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true); setError(null);
    try {
      await api('/api/auth/reset-password', { method: 'POST', body: JSON.stringify({ token, password }) });
      setDone(true);
      setTimeout(() => { router.push('/login'); router.refresh(); }, 1500);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Something went wrong.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="card mx-auto mt-16 max-w-sm p-6">
      <h1 className="text-2xl font-bold">Choose a new password</h1>
      {error && <p className="mt-3 rounded-lg bg-red-50 p-3 text-sm text-red-700">{error}</p>}
      {done ? (
        <p className="mt-4 text-sm text-muted">Password updated. Taking you to sign in…</p>
      ) : (
        <>
          <label className="mt-4 block">
            <span className="label">New password</span>
            <input type="password" required minLength={8} autoComplete="new-password" className="field mt-1" value={password} onChange={(e) => setPassword(e.target.value)} />
          </label>
          <button disabled={busy || !token} className="btn-accent mt-6 w-full">{busy ? 'Please wait…' : 'Set password'}</button>
        </>
      )}
      <p className="mt-4 text-center text-sm text-muted">
        <Link href="/forgot" className="text-accent hover:underline">Request a new link</Link>
      </p>
    </form>
  );
}

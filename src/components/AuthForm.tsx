'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { api } from '@/lib/client';

export function AuthForm({ mode }: { mode: 'login' | 'register' }) {
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [name, setName] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true); setError(null);
    try {
      const path = mode === 'login' ? '/api/auth/login' : '/api/auth/register';
      const body = mode === 'login' ? { email, password } : { email, password, name };
      const user = await api<{ role: string; verificationRequired: boolean }>(path, { method: 'POST', body: JSON.stringify(body) });
      router.push(user.verificationRequired ? '/verify-pending' : user.role === 'ADMIN' ? '/admin' : '/dashboard');
      router.refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Something went wrong.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="card mx-auto mt-16 max-w-sm p-6">
      <h1 className="text-2xl font-bold">{mode === 'login' ? 'Sign in' : 'Create your account'}</h1>
      {error && <p className="mt-3 rounded-lg bg-red-50 p-3 text-sm text-red-700">{error}</p>}
      {mode === 'register' && (
        <label className="mt-4 block">
          <span className="label">Name</span>
          <input className="field mt-1" value={name} onChange={(e) => setName(e.target.value)} />
        </label>
      )}
      <label className="mt-4 block">
        <span className="label">Email</span>
        <input type="email" required className="field mt-1" value={email} onChange={(e) => setEmail(e.target.value)} />
      </label>
      <label className="mt-4 block">
        <span className="label">Password</span>
        <input type="password" required minLength={8} className="field mt-1" value={password} onChange={(e) => setPassword(e.target.value)} />
      </label>
      {mode === 'login' && (
        <p className="mt-2 text-right text-sm">
          <Link href="/forgot" className="text-accent hover:underline">Forgot password?</Link>
        </p>
      )}
      <button disabled={busy} className="btn-accent mt-6 w-full">{busy ? 'Please wait…' : mode === 'login' ? 'Sign in' : 'Create account'}</button>
      <p className="mt-4 text-center text-sm text-muted">
        {mode === 'login' ? (
          <>No account? <Link href="/register" className="text-accent hover:underline">Register</Link></>
        ) : (
          <>Already have one? <Link href="/login" className="text-accent hover:underline">Sign in</Link></>
        )}
      </p>
    </form>
  );
}

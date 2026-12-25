'use client';
import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { api } from '@/lib/client';
import { ResendVerification } from './ResendVerification';

export function VerifyEmail({ token }: { token: string }) {
  const [state, setState] = useState<{ status: 'busy' | 'ok' | 'error'; text: string }>(
    token ? { status: 'busy', text: 'Checking your link…' } : { status: 'error', text: 'This verification link is invalid.' },
  );
  const router = useRouter();
  const [email, setEmail] = useState('');
  const sent = useRef(false); // React strict mode runs effects twice in dev

  useEffect(() => {
    if (!token || sent.current) return;
    sent.current = true;
    api<{ status: string }>('/api/auth/verify', { method: 'POST', body: JSON.stringify({ token }) })
      .then((r) => {
        const already = r.status === 'already-verified';
        setState({ status: 'ok', text: already ? 'Your email is already verified.' : 'Your email is verified.' });
        if (!already) {
          router.push('/dashboard');
          router.refresh();
        }
      })
      .catch((e) => setState({ status: 'error', text: e instanceof Error ? e.message : 'Verification failed.' }));
  }, [token, router]);

  return (
    <div className="card mx-auto mt-16 max-w-sm p-6">
      <h1 className="text-2xl font-bold">Email verification</h1>
      <p className={`mt-3 text-sm ${state.status === 'error' ? 'text-red-700' : 'text-muted'}`}>{state.text}</p>
      {state.status === 'ok' && <Link href="/dashboard" className="btn-accent mt-5 w-full">Continue</Link>}
      {state.status === 'error' && (
        <div className="mt-5">
          <label className="block">
            <span className="label">Email</span>
            <input type="email" className="field mt-1" value={email} onChange={(e) => setEmail(e.target.value)} />
          </label>
          <div className="mt-3"><ResendVerification email={email} /></div>
        </div>
      )}
    </div>
  );
}

import { redirect } from 'next/navigation';
import { db } from '@/lib/db';
import { getSession } from '@/server/auth/jwt';
import { verificationPending } from '@/server/auth/guard';
import { ResendVerification } from '@/components/ResendVerification';
import { LogoutButton } from '@/components/LogoutButton';

export const dynamic = 'force-dynamic';

export default async function VerifyPendingPage() {
  const session = await getSession();
  if (!session) redirect('/login');
  const user = await db.user.findUnique({
    where: { id: session.sub },
    select: { email: true, role: true, emailVerified: true },
  });
  if (!user) redirect('/login');
  if (!verificationPending(user)) redirect('/dashboard');

  return (
    <div className="card mx-auto mt-16 max-w-sm p-6">
      <h1 className="text-2xl font-bold">Check your email</h1>
      <p className="mt-3 text-sm text-muted">
        Click the verification link we emailed to <strong>{user.email}</strong> to activate your account. If nothing
        has arrived, check your spam folder or resend it.
      </p>
      <div className="mt-5">
        <ResendVerification />
      </div>
      <div className="mt-4">
        <LogoutButton />
      </div>
    </div>
  );
}

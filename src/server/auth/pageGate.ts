// Page-side half of the verification gate. The API guards are the real boundary;
// this sends a locked account to the screen where it can do something about it.
import { redirect } from 'next/navigation';
import { db } from '@/lib/db';
import type { SessionClaims } from './jwt';
import { verificationPending } from './guard';

export async function redirectIfUnverified(session: SessionClaims): Promise<void> {
  const user = await db.user.findUnique({
    where: { id: session.sub },
    select: { role: true, emailVerified: true },
  });
  if (user && verificationPending(user)) redirect('/verify-pending');
}

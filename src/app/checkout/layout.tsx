import { redirect } from 'next/navigation';
import { getSession } from '@/server/auth/jwt';
import { redirectIfUnverified } from '@/server/auth/pageGate';

export default async function CheckoutLayout({ children }: { children: React.ReactNode }) {
  const session = await getSession();
  if (!session) redirect('/login');
  await redirectIfUnverified(session);
  return children;
}

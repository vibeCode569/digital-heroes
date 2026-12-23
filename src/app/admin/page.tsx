import { redirect } from 'next/navigation';
import { getSession } from '@/server/auth/jwt';
import { AdminConsole } from '@/components/AdminConsole';

export const dynamic = 'force-dynamic';

export default async function AdminPage() {
  const session = await getSession();
  if (!session) redirect('/login');
  if (session.role !== 'ADMIN') redirect('/dashboard');
  return <AdminConsole />;
}

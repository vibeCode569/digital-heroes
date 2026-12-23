import { redirect } from 'next/navigation';
import { getSession } from '@/server/auth/jwt';
import { UsersAdmin } from '@/components/UsersAdmin';

export const dynamic = 'force-dynamic';

// Server component: gates on the session role; the data API re-checks admin.
export default async function AdminUsersPage() {
  const session = await getSession();
  if (!session) redirect('/login');
  if (session.role !== 'ADMIN') redirect('/dashboard');
  return <UsersAdmin currentUserId={session.sub} />;
}

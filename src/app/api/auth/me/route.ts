import { ok, handler } from '@/lib/api';
import { getSession } from '@/server/auth/jwt';
import { db } from '@/lib/db';

export const GET = handler(async () => {
  const session = await getSession();
  if (!session) return ok({ user: null });
  const user = await db.user.findUnique({
    where: { id: session.sub },
    select: { id: true, email: true, role: true, name: true, company: true, phone: true, emailVerified: true },
  });
  return ok({ user });
});

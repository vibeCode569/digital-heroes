import { ok, handler } from '@/lib/api';
import { requireVerifiedUser } from '@/server/auth/guard';
import { db } from '@/lib/db';

// Customer order history (PRD §09/10). Scoped to the authenticated user.
export const GET = handler(async () => {
  const session = await requireVerifiedUser();
  const orders = await db.order.findMany({
    where: { userId: session.sub },
    orderBy: { createdAt: 'desc' },
    include: {
      items: { include: { product: { select: { name: true } } } },
      payment: { select: { status: true } },
      proofs: { where: { isCurrent: true }, select: { version: true, status: true } },
    },
  });
  return ok(orders);
});

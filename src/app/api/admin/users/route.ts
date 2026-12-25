import { ok, handler } from '@/lib/api';
import { requireAdmin } from '@/server/auth/guard';
import { db } from '@/lib/db';
import { effectiveTier } from '@/server/tiers/benefits';
import type { Prisma } from '@prisma/client';

// List users for admin user management (PRD §C, §11 "Manage users").
// Optional filters: ?query= (email / name contains, case-insensitive), ?role=.
export const GET = handler(async (req: Request) => {
  await requireAdmin();
  const url = new URL(req.url);
  const query = url.searchParams.get('query')?.trim();
  const role = url.searchParams.get('role');

  const where: Prisma.UserWhereInput = {};
  if (role === 'CUSTOMER' || role === 'ADMIN') where.role = role;
  if (query) {
    where.OR = [
      { email: { contains: query, mode: 'insensitive' } },
      { name: { contains: query, mode: 'insensitive' } },
    ];
  }

  const users = await db.user.findMany({
    where,
    orderBy: { createdAt: 'desc' },
    // passwordHash is deliberately never selected.
    select: {
      id: true, email: true, name: true, company: true, role: true, active: true, createdAt: true,
      tier: true, subscription: { select: { currentPeriodEnd: true } },
      _count: { select: { orders: true } },
    },
  });
  return ok(
    users.map(({ _count, subscription, tier, ...u }) => ({
      ...u,
      tier: effectiveTier({ tier, subscription }),
      orderCount: _count.orders,
    })),
  );
});

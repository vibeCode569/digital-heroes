import { ok, handler } from '@/lib/api';
import { requireAdmin } from '@/server/auth/guard';
import { db } from '@/lib/db';
import { benefitsFor, effectiveTier } from '@/server/tiers/benefits';
import type { Prisma } from '@prisma/client';

// Searchable job database with filters (PRD §11).
export const GET = handler(async (req: Request) => {
  await requireAdmin();
  const url = new URL(req.url);
  const status = url.searchParams.get('status');
  const customer = url.searchParams.get('customer');
  const product = url.searchParams.get('product');
  const from = url.searchParams.get('from');
  const to = url.searchParams.get('to');

  const where: Prisma.OrderWhereInput = {};
  if (status) where.status = status as Prisma.OrderWhereInput['status'];
  if (customer) where.user = { OR: [{ email: { contains: customer, mode: 'insensitive' } }, { name: { contains: customer, mode: 'insensitive' } }] };
  if (product) where.items = { some: { product: { OR: [{ name: { contains: product, mode: 'insensitive' } }, { division: { slug: product } }] } } };
  if (from || to) where.createdAt = { ...(from ? { gte: new Date(from) } : {}), ...(to ? { lte: new Date(to) } : {}) };

  const orders = await db.order.findMany({
    where,
    orderBy: { createdAt: 'desc' },
    include: {
      user: { select: { email: true, name: true, tier: true, subscription: { select: { currentPeriodEnd: true } } } },
      items: { include: { product: { select: { name: true } } } },
      payment: { select: { status: true } },
      proofs: { where: { isCurrent: true }, select: { version: true, status: true } },
      productionJob: { select: { status: true } },
    },
  });
  // Priority customers' open jobs go to the top; date order is kept otherwise.
  const flagged = orders.map((o: any) => ({
    ...o,
    priority:
      o.status !== 'COMPLETED' &&
      o.status !== 'CANCELLED' &&
      benefitsFor(effectiveTier(o.user)).priorityProduction,
  }));
  flagged.sort((a: any, b: any) => Number(b.priority) - Number(a.priority));
  return ok(flagged);
});

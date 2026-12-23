import { ok, handler } from '@/lib/api';
import { requireAdmin } from '@/server/auth/guard';
import { db } from '@/lib/db';

// Reports & analytics (PRD §11): total orders, revenue, product-family throughput.
export const GET = handler(async () => {
  await requireAdmin();

  const [totalOrders, paid, byDivision] = await Promise.all([
    db.order.count(),
    db.order.findMany({
      where: { payment: { status: 'SUCCEEDED' } },
      select: { total: true },
    }),
    db.orderItem.findMany({
      select: { quantity: true, product: { select: { division: { select: { name: true } } } } },
    }),
  ]);

  const revenue = paid.reduce((s, o) => s + o.total, 0);

  const throughput: Record<string, number> = {};
  for (const item of byDivision) {
    const name = item.product.division.name;
    throughput[name] = (throughput[name] ?? 0) + item.quantity;
  }

  const statusCounts = await db.order.groupBy({ by: ['status'], _count: true });

  return ok({
    totalOrders,
    paidOrders: paid.length,
    revenuePence: revenue,
    productFamilyThroughput: throughput,
    statusCounts: Object.fromEntries(statusCounts.map((s) => [s.status, s._count])),
  });
});

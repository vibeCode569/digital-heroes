import { ok, handler } from '@/lib/api';
import { db } from '@/lib/db';

// Product-family hub data (PRD §04). Public.
export const GET = handler(async () => {
  const divisions = await db.division.findMany({
    where: { active: true },
    orderBy: { sortOrder: 'asc' },
    include: { products: { where: { active: true }, select: { id: true, slug: true, name: true, summary: true } } },
  });
  return ok(divisions);
});

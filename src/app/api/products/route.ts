import { ok, handler } from '@/lib/api';
import { db } from '@/lib/db';

// Catalogue listing, optionally filtered by division slug. Public.
export const GET = handler(async (req: Request) => {
  const url = new URL(req.url);
  const division = url.searchParams.get('division');
  const products = await db.product.findMany({
    where: { active: true, ...(division ? { division: { slug: division } } : {}) },
    include: { division: { select: { slug: true, name: true } } },
    orderBy: { name: 'asc' },
  });
  return ok(products);
});

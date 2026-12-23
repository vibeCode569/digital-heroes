import { ok, fail, handler } from '@/lib/api';
import { db } from '@/lib/db';

// Product detail + full configuration surface (PRD §04). Public.
export const GET = handler(async (_req: Request, ctx: { params: Promise<{ slug: string }> }) => {
  const { slug } = await ctx.params;
  const product = await db.product.findUnique({
    where: { slug },
    include: {
      division: true,
      options: { include: { values: { orderBy: { sortOrder: 'asc' } } }, orderBy: { sortOrder: 'asc' } },
      volumeTiers: { orderBy: { minQty: 'asc' } },
      templates: { select: { id: true, slug: true, name: true, spec: true } },
    },
  });
  if (!product || !product.active) return fail(404, 'Product not found.');
  return ok(product);
});

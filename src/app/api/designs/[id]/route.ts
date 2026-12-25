import { ok, fail, handler } from '@/lib/api';
import { requireVerifiedUser } from '@/server/auth/guard';
import { db } from '@/lib/db';

// Delete an unused draft, to free a slot under the saved-design limit. Designs
// used by an order or proof are kept: reorder and production depend on them.
export const DELETE = handler(async (_req: Request, ctx: { params: Promise<{ id: string }> }) => {
  const session = await requireVerifiedUser();
  const { id } = await ctx.params;
  const removed = await db.design.deleteMany({
    where: { id, userId: session.sub, orderItems: { none: {} }, proofs: { none: {} } },
  });
  if (removed.count === 0) return fail(409, 'This design cannot be deleted.');
  return ok({ deleted: true });
});

import { ok, handler } from '@/lib/api';
import { requireOrderOwner } from '@/server/auth/guard';
import { db } from '@/lib/db';
import { approvedProofVersion } from '@/server/proofs/service';

// Order detail. Customer sees everything EXCEPT production files; admin sees all.
export const GET = handler(async (_req: Request, ctx: { params: Promise<{ id: string }> }) => {
  const { id } = await ctx.params;
  const { isAdmin } = await requireOrderOwner(id);
  const order = await db.order.findUniqueOrThrow({
    where: { id },
    include: {
      items: { include: { product: { select: { name: true, slug: true } }, design: true } },
      payment: true,
      proofs: { orderBy: { version: 'asc' }, include: { events: { orderBy: { createdAt: 'asc' } } } },
      statusHistory: { orderBy: { createdAt: 'asc' } },
      invoice: true,
      productionJob: isAdmin ? { include: { printFiles: { include: { asset: { select: { storageKey: true, filename: true, mimeType: true, byteSize: true } } } }, csvJob: true } } : false,
    },
  });
  const unlocked = (await approvedProofVersion(id)) !== null;
  return ok({ order, productionUnlocked: unlocked, viewerIsAdmin: isAdmin });
});

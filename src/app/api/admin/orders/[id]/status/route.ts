import { z } from 'zod';
import { ok, handler, fail } from '@/lib/api';
import { requireAdmin } from '@/server/auth/guard';
import { advanceOrder } from '@/server/orders/service';
import { notifyOrderEvent } from '@/server/notify';

const schema = z.object({
  to: z.enum(['QUOTE', 'ORDER', 'ARTWORK', 'PROOF', 'PRODUCTION', 'COMPLETED', 'CANCELLED']),
  note: z.string().optional(),
});

export const POST = handler(async (req: Request, ctx: { params: Promise<{ id: string }> }) => {
  const session = await requireAdmin();
  const { id } = await ctx.params;
  const body = schema.parse(await req.json());
  try {
    await advanceOrder(id, body.to, session.sub, body.note);
    if (body.to === 'COMPLETED') await notifyOrderEvent(id, 'order.completed', 'Your order is complete', 'completed');
    return ok({ status: body.to });
  } catch (e) {
    return fail(409, e instanceof Error ? e.message : 'Invalid transition.');
  }
});

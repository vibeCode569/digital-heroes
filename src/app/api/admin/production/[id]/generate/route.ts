import { z } from 'zod';
import { ok, handler, fail } from '@/lib/api';
import { requireAdmin } from '@/server/auth/guard';
import { generateProduction, ProductionError } from '@/server/production/generate';
import { advanceOrder, canTransition } from '@/server/orders/service';
import { db } from '@/lib/db';
import { notifyOrderEvent } from '@/server/notify';

const schema = z.object({ csv: z.string().optional() });

// Admin generates print-ready files for an order (PRD §07/11). Approval-gated.
export const POST = handler(async (req: Request, ctx: { params: Promise<{ id: string }> }) => {
  await requireAdmin();
  const { id } = await ctx.params;
  const body = schema.parse(await req.json().catch(() => ({})));
  try {
    const result = await generateProduction(id, { csv: body.csv });
    const order = await db.order.findUniqueOrThrow({ where: { id }, select: { status: true } });
    if (order.status === 'PROOF' && canTransition('PROOF', 'PRODUCTION')) {
      await advanceOrder(id, 'PRODUCTION', undefined, `Production files generated (job ${result.jobId})`);
      await notifyOrderEvent(id, 'order.update', 'Your order is in production', 'production');
    }
    return ok(result);
  } catch (e) {
    if (e instanceof ProductionError) return fail(e.status, e.message);
    throw e;
  }
});

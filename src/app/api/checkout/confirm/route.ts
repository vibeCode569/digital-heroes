import { z } from 'zod';
import { ok, fail, handler } from '@/lib/api';
import { requireOrderOwner } from '@/server/auth/guard';
import { db } from '@/lib/db';
import { advanceOrder } from '@/server/orders/service';
import { notifyOrderEvent } from '@/server/notify';

// Mock-gateway confirmation (PRD §05/08). Real providers are
// verified server-side elsewhere and this route refuses them. The `outcome` simulates the
// four payment states required by the PRD.
const schema = z.object({
  orderId: z.string().min(1),
  outcome: z.enum(['success', 'fail', 'cancel']).default('success'),
});

export const POST = handler(async (req: Request) => {
  const body = schema.parse(await req.json());
  await requireOrderOwner(body.orderId);

  const payment = await db.payment.findUnique({ where: { orderId: body.orderId } });
  if (!payment) return fail(404, 'No payment for this order.');
  if (payment.provider !== 'mock') {
    return fail(409, 'This order uses a real payment provider; its status is verified server-side.');
  }
  if (payment.status === 'SUCCEEDED') {
    // Idempotent: already paid.
    return ok({ status: 'SUCCEEDED', idempotent: true });
  }

  const map = { success: 'SUCCEEDED', fail: 'FAILED', cancel: 'CANCELLED' } as const;
  const status = map[body.outcome];

  await db.payment.update({ where: { orderId: body.orderId }, data: { status } });

  if (status === 'SUCCEEDED') {
    // Advance order into the artwork stage; order + payment states stay separate.
    await advanceOrder(body.orderId, 'ARTWORK', undefined, 'Payment captured (mock)');
    await notifyOrderEvent(body.orderId, 'order.update', 'Payment received');
  }

  return ok({ status });
});

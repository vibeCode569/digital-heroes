import { z } from 'zod';
import { ok, handler, fail } from '@/lib/api';
import { requireOrderOwner } from '@/server/auth/guard';
import { createProofVersion, ProofError } from '@/server/proofs/service';
import { advanceOrder, canTransition } from '@/server/orders/service';
import { db } from '@/lib/db';
import { notifyOrderEvent } from '@/server/notify';

const schema = z.object({ designId: z.string().min(1) });

// Generate the next proof version for an order from a saved design (PRD §08).
export const POST = handler(async (req: Request, ctx: { params: Promise<{ id: string }> }) => {
  const { id } = await ctx.params;
  await requireOrderOwner(id);
  const body = schema.parse(await req.json());
  try {
    const proof = await createProofVersion(id, body.designId);
    // Move the order into PROOF if it's legally able to.
    const order = await db.order.findUniqueOrThrow({ where: { id }, select: { status: true } });
    if (order.status === 'ARTWORK' && canTransition('ARTWORK', 'PROOF')) {
      await advanceOrder(id, 'PROOF', undefined, `Proof v${proof.version} generated`);
    }
    await notifyOrderEvent(id, 'proof.status', `Proof v${proof.version} ready for review`, `v${proof.version}`);
    return ok(proof, 201);
  } catch (e) {
    if (e instanceof ProofError) return fail(e.status, e.message);
    throw e;
  }
});

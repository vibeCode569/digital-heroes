import { z } from 'zod';
import { ok, handler, fail } from '@/lib/api';
import { requireOrderOwner } from '@/server/auth/guard';
import { requestProofChanges, ProofError } from '@/server/proofs/service';
import { notifyOrderEvent } from '@/server/notify';

const schema = z.object({ comment: z.string().min(1, 'Please describe the change.') });

export const POST = handler(async (req: Request, ctx: { params: Promise<{ id: string; version: string }> }) => {
  const { id, version } = await ctx.params;
  const { session } = await requireOrderOwner(id);
  const v = Number(version);
  const body = schema.parse(await req.json());
  try {
    await requestProofChanges(id, v, session.sub, body.comment);
    await notifyOrderEvent(id, 'proof.status', `Changes requested on proof v${v}`, `revreq-v${v}`);
    return ok({ requested: true, version: v });
  } catch (e) {
    if (e instanceof ProofError) return fail(e.status, e.message);
    throw e;
  }
});
